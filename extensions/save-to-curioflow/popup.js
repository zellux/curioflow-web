import { serverAddress } from "./shared.js";

const $ = (id) => document.getElementById(id);
const states = {
  loading: { heading: "Saving…", message: "Adding this page to your library." },
  saved: { heading: "Saved to Curioflow", message: "Added to your library.", symbol: "✓", primary: "Open article ↗" },
  "already-saved": { heading: "Already saved", message: "This article is already in your library.", symbol: "↺", primary: "Open article ↗" },
  setup: { heading: "Connect to Curioflow", message: "This extension requires a Curioflow server. Already have one? Enter its HTTPS address.", symbol: "↗", primary: "Set server address" },
  auth: { heading: "Sign in required", symbol: "!", primary: "Sign in to Curioflow ↗", retry: true },
  error: { heading: "Could not save", symbol: "!", retry: true }
};

let tabId;
let server;
let action;
const sessionLabels = {
  checking: "Checking sign-in status…",
  "signed-in": "Signed in",
  "signed-out": "Signed out",
  error: "Sign-in status unavailable"
};
const saveSession = {
  saved: "signed-in",
  "already-saved": "signed-in",
  auth: "signed-out",
  setup: ""
};
const signedOut = {
  status: "auth",
  message: "Sign in to Curioflow in this browser, then reopen the extension."
};

$("settings").onclick = () => chrome.runtime.openOptionsPage();
$("primary").onclick = () => action?.();
$("retry").onclick = () => save();
$("sign-out").onclick = () => signOut();

function renderSession(status) {
  $("session-label").textContent = sessionLabels[status] || "";
  $("session-row").hidden = !sessionLabels[status];
  $("sign-out").hidden = status !== "signed-in";
  $("session-error").hidden = true;
  $("session-error").textContent = "";
}

function render(result) {
  const state = states[result.status];
  const loading = result.status === "loading";
  const articleUrl = result.articleUrl;
  $("content").dataset.state = result.status;
  $("heading").textContent = state.heading;
  $("message").textContent = result.message || state.message || "";
  $("symbol").textContent = state.symbol || "";
  $("title").textContent = result.title || "";
  $("article").hidden = !result.title;
  $("article").title = result.title || "";
  $("primary").textContent = state.primary || "";
  $("primary").hidden = !state.primary;
  $("retry").hidden = !state.retry || !Number.isInteger(tabId);
  $("setup-guide").hidden = result.status !== "setup";
  $("feedback").setAttribute("aria-busy", String(loading));

  if (result.status === "setup") {
    action = () => chrome.runtime.openOptionsPage();
  } else if (result.status === "auth") {
    action = () => chrome.tabs.create({ url: `${server}/login` });
  } else {
    action = articleUrl ? () => chrome.tabs.create({ url: articleUrl }) : undefined;
  }
}

async function save() {
  renderSession("checking");
  render({ status: "loading" });
  let result;
  try {
    result = await chrome.runtime.sendMessage({ type: "save", tabId });
  } catch {
    result = { status: "error", message: "Could not reach the extension’s background worker. Close the popup and try again." };
  }
  await renderWithSession(result);
}

async function sessionMessage(type) {
  try {
    return (await chrome.runtime.sendMessage({ type, server })).status;
  } catch {
    return "error";
  }
}

async function renderWithSession(result) {
  const status = saveSession[result.status] ?? await sessionMessage("session");
  render(status === "signed-out" && result.status !== "auth" ? signedOut : result);
  renderSession(status === "setup" ? "error" : status);
}

async function signOut() {
  const button = $("sign-out");
  const primary = $("primary");
  const retry = $("retry");
  button.disabled = true;
  primary.disabled = true;
  retry.disabled = true;
  button.textContent = "Signing out…";
  $("session-error").hidden = true;

  const status = await sessionMessage("sign-out");
  if (status === "signed-out") {
    render(signedOut);
    renderSession(status);
  } else {
    if (status === "setup") renderSession("error");
    $("session-error").textContent = status === "setup"
      ? "Server settings changed. Reopen the extension and try again."
      : "Could not sign out. Try again.";
    $("session-error").hidden = false;
  }
  button.textContent = "Sign out";
  button.disabled = false;
  primary.disabled = false;
  retry.disabled = false;
  if (status === "signed-out") primary.focus();
}

async function initialize() {
  const { server: configured } = await chrome.storage.local.get("server");
  if (!configured) {
    render({ status: "setup" });
    return;
  }
  try {
    server = serverAddress(configured);
  } catch (error) {
    render({ status: "setup", message: error.message });
    return;
  }
  const serverLabel = $("server-label");
  serverLabel.textContent = server;
  serverLabel.title = server;
  $("server-info").hidden = false;
  renderSession("checking");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!Number.isInteger(tab?.id) || !/^https?:\/\//i.test(tab?.url || "")) {
    await renderWithSession({ status: "error", message: "Open an HTTP or HTTPS page, then click the extension icon again." });
    return;
  }
  tabId = tab.id;
  await save();
}

initialize().catch(() => render({ status: "error", message: "Could not load extension settings. Reopen the popup and try again." }));
