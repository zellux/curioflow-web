import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { hostPermission, pageAddress, requestSession, savePage, serverAddress } from "./shared.js";

test("server and page addresses preserve ports and paths but reject unsafe input", () => {
  assert.equal(serverAddress(" https://reader.test:8443/ "), "https://reader.test:8443");
  assert.throws(() => serverAddress("http://192.168.1.20:3000"), /Use an HTTPS server address/);
  assert.equal(serverAddress("https://example.com/reader/"), "https://example.com/reader");
  assert.equal(serverAddress("https://example.com/reader/home"), "https://example.com/reader/home");
  assert.equal(hostPermission("https://reader.test:8443"), "https://reader.test/*");
  for (const url of ["example.com", "file:///tmp", "https://user:pass@example.com", "https://example.com?token=abc", "https://example.com/#foo"]) assert.throws(() => serverAddress(url));
  for (const url of ["chrome://extensions", "file:///tmp/x", "javascript:alert(1)", "https://user:pass@example.com"]) assert.throws(() => pageAddress(url));
  assert.equal(pageAddress("http://example.com/story"), "http://example.com/story");
  assert.equal(pageAddress("https://example.com/story?a=1#part"), "https://example.com/story?a=1#part");
});

test("a pasted Curioflow home URL resolves to the server origin", () => {
  assert.equal(serverAddress("https://curioflow.zellux.me/home"), "https://curioflow.zellux.me");
  assert.equal(serverAddress(" https://reader.test:8443/home/ "), "https://reader.test:8443");
});

test("save uses session credentials and returns an encoded reader route", async () => {
  const result = await savePage("https://reader.test/base", "https://example.com/story", "Browser title", async (url, init) => {
    assert.equal(url, "https://reader.test/base/api/urls");
    assert.equal(init.credentials, "include");
    assert.equal(init.redirect, "error");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), { url: "https://example.com/story", title: "Browser title" });
    return Response.json({ item: { id: "a/b", title: "An article" } }, { status: 201 });
  });
  assert.equal(result.articleUrl, "https://reader.test/base/item/a%2Fb");
  assert.equal(result.status, "saved");
});

test("save reports an existing article and retains its reader route", async () => {
  const result = await savePage("https://reader.test", "https://example.com/story", undefined, async () =>
    Response.json({ item: { id: "existing", title: "Library title" }, alreadySaved: true }, { status: 201 })
  );
  assert.deepEqual(result, {
    status: "already-saved",
    title: "Library title",
    articleUrl: "https://reader.test/item/existing"
  });
});

test("authentication, HTTP, malformed responses and network failures never report success", async () => {
  for (const status of [401, 403]) {
    assert.equal((await savePage("https://reader.test", "https://example.com", undefined, async () => new Response("", { status }))).status, "auth");
  }
  for (const response of [new Response("<html>Login</html>"), Response.json({ item: {} }), Response.json({ error: "Unavailable" }, { status: 503 })]) {
    await assert.rejects(savePage("https://reader.test", "https://example.com", undefined, async () => response));
  }
  await assert.rejects(savePage("https://reader.test", "https://example.com", undefined, async () => { throw new TypeError("fetch failed"); }), /Could not confirm the save/);
});

test("session requests use the browser cookie and verify the server response", async () => {
  for (const [method, response, status] of [
    ["GET", Response.json({ user: { id: "demo" } }), "signed-in"],
    ["GET", new Response(null, { status: 401 }), "signed-out"],
    ["DELETE", Response.json({ ok: true }), "signed-out"],
    ["DELETE", new Response(null, { status: 401 }), "signed-out"]
  ]) {
    assert.equal(await requestSession("https://reader.test/base", method, async (url, init) => {
      assert.equal(url, "https://reader.test/base/api/mobile/session");
      assert.equal(init.method, method);
      assert.equal(init.credentials, "include");
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      return response;
    }), status);
  }
  await assert.rejects(requestSession("https://reader.test", "GET", async () => new Response("<html>Login</html>")));
  await assert.rejects(requestSession("https://reader.test", "DELETE", async () => new Response(null, { status: 403 })));
});

test("worker merges in-flight saves and rejects messages from other pages", async () => {
  let listener;
  let finish;
  let calls = 0;
  const chrome = {
    storage: { local: { get: async () => ({ server: "https://reader.test" }) } },
    permissions: { contains: async () => true },
    tabs: { get: async () => ({ url: "https://example.com/article", title: "Current tab title" }) },
    runtime: { id: "extension", getURL: (p) => `chrome-extension://extension/${p}`, onMessage: { addListener: (fn) => { listener = fn; } } }
  };
  const source = await readFile(new URL("background.js", import.meta.url), "utf8");
  vm.runInNewContext(source.replace(/^import .*;\n/, ""), {
    chrome, hostPermission, pageAddress, serverAddress,
    savePage: (_server, _url, title) => { assert.equal(title, "Current tab title"); calls++; return new Promise((resolve) => { finish = resolve; }); }
  });
  const sender = { id: "extension", url: chrome.runtime.getURL("popup.html") };
  const send = () => new Promise((resolve) => assert.equal(listener({ type: "save", tabId: 1 }, sender, resolve), true));
  const a = send(); const b = send();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  finish({ status: "saved" });
  assert.deepEqual(await a, await b);
  assert.equal(listener({ type: "save", tabId: 1 }, { ...sender, url: "https://evil.test" }, () => assert.fail()), undefined);
});

for (const [status, heading] of [["saved", "Saved to Curioflow"], ["already-saved", "Already saved"]]) {
  test(`popup renders ${status} as safe text and opens the returned article`, async () => {
    const dom = new JSDOM(await readFile(new URL("popup.html", import.meta.url), "utf8"));
    const opened = [];
    const requests = [];
    const chrome = {
      storage: { local: { get: async () => ({ server: "https://reader.test" }) } },
      tabs: { query: async () => [{ id: 7, url: "https://example.com/story" }], create: (args) => opened.push(args) },
      runtime: { sendMessage: async (message) => { requests.push(message); return { status, title: "<img src=x onerror=alert(1)>", articleUrl: "https://reader.test/item/123" }; } }
    };
    vm.runInNewContext((await readFile(new URL("popup.js", import.meta.url), "utf8")).replace(/^import .*;\n/, ""), { document: dom.window.document, chrome, serverAddress });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].tabId, 7);
    const document = dom.window.document;
    assert.equal(document.getElementById("heading").textContent, heading);
    assert.equal(document.getElementById("content").dataset.state, status);
    assert.equal(document.getElementById("session-label").textContent, "Signed in");
    assert.equal(document.getElementById("sign-out").hidden, false);
    assert.equal(document.getElementById("setup-guide").hidden, true);
    assert.equal(document.getElementById("retry").hidden, true);
    assert.equal(document.getElementById("title").children.length, 0);
    document.getElementById("primary").click();
    assert.equal(opened[0].url, "https://reader.test/item/123");
    dom.window.close();
  });
}

test("popup authentication recovery opens the login for a previously saved home URL", async () => {
  const dom = new JSDOM(await readFile(new URL("popup.html", import.meta.url), "utf8"));
  let opened;
  const chrome = {
    storage: { local: { get: async () => ({ server: "https://reader.test:8443/home" }) } },
    tabs: { query: async () => [{ id: 1, url: "https://example.com" }], create: ({ url }) => { opened = url; } },
    runtime: { sendMessage: async () => ({ status: "auth", message: "Please sign in." }) }
  };
  vm.runInNewContext((await readFile(new URL("popup.js", import.meta.url), "utf8")).replace(/^import .*;\n/, ""), { document: dom.window.document, chrome, serverAddress });
  await new Promise((resolve) => setImmediate(resolve));
  dom.window.document.getElementById("primary").click();
  assert.equal(opened, "https://reader.test:8443/login");
  assert.equal(dom.window.document.getElementById("retry").hidden, false);
  assert.equal(dom.window.document.getElementById("session-label").textContent, "Signed out");
  assert.equal(dom.window.document.getElementById("sign-out").hidden, true);
  dom.window.close();
});

test("popup checks the session on an unsupported tab and allows retrying a failed sign-out", async () => {
  const dom = new JSDOM(await readFile(new URL("popup.html", import.meta.url), "utf8"));
  const { document } = dom.window;
  const server = "https://reader.test";
  let signOutAttempts = 0;
  const chrome = {
    storage: { local: { get: async () => ({ server }) } },
    tabs: { query: async () => [{ id: 1, url: "chrome://extensions" }] },
    runtime: { sendMessage: async (message) => {
      assert.equal(message.server, server);
      if (message.type === "session") return { status: "signed-in" };
      assert.equal(message.type, "sign-out");
      signOutAttempts++;
      return { status: signOutAttempts === 1 ? "error" : "signed-out" };
    } }
  };
  const source = await readFile(new URL("popup.js", import.meta.url), "utf8");
  vm.runInNewContext(source.replace(/^import .*;\n/, ""), { document, chrome, serverAddress });
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  await settled();

  const signOut = document.getElementById("sign-out");
  assert.equal(signOut.hidden, false);
  signOut.click();
  assert.equal(signOut.disabled, true);
  await settled();
  assert.equal(signOut.disabled, false);
  assert.equal(document.getElementById("session-label").textContent, "Signed in");
  assert.equal(document.getElementById("session-error").textContent, "Could not sign out. Try again.");

  signOut.click();
  await settled();
  assert.equal(signOut.hidden, true);
  assert.equal(document.getElementById("session-label").textContent, "Signed out");
  assert.equal(document.getElementById("session-error").hidden, true);
  assert.equal(document.activeElement.id, "primary");
  assert.equal(document.getElementById("primary").textContent, "Sign in to Curioflow ↗");
  dom.window.close();
});

test("popup offers setup and installation help without a usable server address", async () => {
  const dom = new JSDOM(await readFile(new URL("popup.html", import.meta.url), "utf8"));
  let openedSettings = false;
  const chrome = {
    storage: { local: { get: async () => ({ server: "http://localhost:3000" }) } },
    tabs: { query: async () => assert.fail("Should not read the current tab") },
    runtime: {
      openOptionsPage: () => { openedSettings = true; },
      sendMessage: async () => assert.fail("Should not request a save")
    }
  };
  const source = await readFile(new URL("popup.js", import.meta.url), "utf8");
  const { document } = dom.window;
  vm.runInNewContext(source.replace(/^import .*;\n/, ""), { document, chrome, serverAddress });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(document.getElementById("message").textContent, /Use an HTTPS server address/);
  const guide = document.getElementById("setup-guide");
  assert.equal(guide.hidden, false);
  assert.equal(guide.querySelector("a").href, "https://curioflow.net/#self-host");
  document.getElementById("primary").click();
  assert.equal(openedSettings, true);
  dom.window.close();
});
