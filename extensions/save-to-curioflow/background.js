import { hostPermission, pageAddress, requestSession, savePage, serverAddress } from "./shared.js";

// Keep the request independent of the popup, and coalesce repeated clicks.
const pending = new Map();
async function permittedServer() {
  const { server: configured } = await chrome.storage.local.get("server");
  if (!configured) return;
  const server = serverAddress(configured);
  if (await chrome.permissions.contains({ origins: [hostPermission(server)] })) return server;
}

async function save(tabId) {
  const server = await permittedServer();
  if (!server) return { status: "setup" };
  const tab = await chrome.tabs.get(tabId);
  const url = pageAddress(tab.url || "");
  const key = JSON.stringify([server, url]);
  if (pending.has(key)) return pending.get(key);
  const request = savePage(server, url, tab.title);
  pending.set(key, request);
  try { return await request; } finally { pending.delete(key); }
}

async function session(expectedServer, method) {
  const server = await permittedServer();
  if (!server || server !== expectedServer) return { status: "setup" };
  return { status: await requestSession(server, method) };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL("popup.html")) return;
  if (message?.type === "save" && Number.isInteger(message.tabId)) {
    save(message.tabId).then(respond, (error) => respond({ status: "error", message: error.message || "Could not save. Try again." }));
  } else if (message?.type === "session" || message?.type === "sign-out") {
    session(message.server, message.type === "sign-out" ? "DELETE" : "GET")
      .then(respond, () => respond({ status: "error" }));
  } else {
    return;
  }
  return true;
});
