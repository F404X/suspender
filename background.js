import {
  IS_FIREFOX, isListed, isSuspendable, isSuspended, loadMissing, loadSettings, parseSuspended, suspendedUrl,
} from "./core.js";
import { t } from "./i18n.js";

// The worker is unloaded between events: all state is on disk, except short-lived flags that must vanish with the session.
const ready = start();

async function start() {
  if (!(await chrome.alarms.get("tick"))) await chrome.alarms.create("tick", { periodInMinutes: 1 });
  if ((await chrome.storage.session.get("running")).running) return;
  // First run since the browser started or the extension was reloaded. Browsers close an extension's
  // tabs when it is unloaded, so set the last list aside before tick() replaces it.
  const { list = [] } = await chrome.storage.local.get("list");
  await chrome.storage.local.set({ lost: list });
  await chrome.storage.session.set({ running: true });
}

async function saveList(tabs) {
  const next = tabs.filter(isSuspended).map(({ url, windowId, index, pinned }) => ({ url, windowId, index, pinned }));
  const { list = [] } = await chrome.storage.local.get("list");
  if (JSON.stringify(next) !== JSON.stringify(list)) await chrome.storage.local.set({ list: next });
}

async function recover() {
  await ready;
  for (const { url, windowId, index, pinned } of await loadMissing()) {
    const tab = { url, pinned, active: false };
    await chrome.tabs.create({ ...tab, windowId, index }).catch(() => chrome.tabs.create(tab));
  }
  await chrome.storage.local.set({ lost: [] });
}

// Text typed in Firefox tabs, by address. One change at a time, since tabs are suspended in parallel.
let typedQueue = Promise.resolve();
function changeTyped(change) {
  const result = typedQueue.then(async () => {
    const { typed = {} } = await chrome.storage.local.get("typed");
    const answer = change(typed);
    await chrome.storage.local.set({ typed });
    return answer;
  });
  typedQueue = result.catch(() => {});
  return result;
}

async function saveTyped({ id, url }) {
  const frames = await chrome.scripting
    .executeScript({ target: { tabId: id }, func: () => globalThis.readTyped?.() ?? [] })
    .catch(() => []);
  if (frames[0]?.result?.length) await changeTyped((typed) => { typed[url] = frames[0].result; });
}

function takeTyped(url) {
  return changeTyped((typed) => {
    const fields = typed[url] ?? [];
    delete typed[url];
    return fields;
  });
}

async function suspend(tab) {
  if (!isSuspendable(tab)) return;
  if (IS_FIREFOX && !tab.discarded) await saveTyped(tab);
  // Chromium serves saved icons itself; Firefox only offers them here.
  if (IS_FIREFOX && tab.favIconUrl?.startsWith("data:")) {
    await chrome.storage.local.set({ [`icon:${new URL(tab.url).host}`]: tab.favIconUrl });
  }
  await chrome.tabs.update(tab.id, { url: suspendedUrl(tab) });
}

// Only the sleeping page can go back reliably: Chromium's tabs.goBack skips pages the user never clicked in.
async function wake(tab) {
  if (!isSuspended(tab)) return;
  await chrome.storage.session.set({ [`wake:${tab.id}`]: true });
  await chrome.tabs.reload(tab.id);
}

// Runs inside the page, next to typing.js.
function pageHasUnsavedWork() {
  for (const field of globalThis.edited ?? []) {
    if (field.isConnected && (field.value ?? field.textContent).trim()) return true;
  }
  // Ask the page the way the browser would before leaving it.
  const leaving = document.createEvent("BeforeUnloadEvent");
  leaving.initEvent("beforeunload", false, true);
  dispatchEvent(leaving);
  return leaving.defaultPrevented || Boolean(leaving.returnValue);
}

async function hasUnsavedWork(tabId) {
  const answer = chrome.scripting
    .executeScript({ target: { tabId, allFrames: true }, func: pageHasUnsavedWork })
    .then((frames) => frames.some((frame) => frame.result), () => false);
  // A frozen or hung page never answers; leave it alone.
  return Promise.race([answer, new Promise((resolve) => setTimeout(resolve, 3000, true))]);
}

async function suspendIfFree(tab, s) {
  const free = (tab) =>
    !tab.active && !tab.discarded && isSuspendable(tab) &&
    !(s.keepPinned && tab.pinned) && !(s.keepAudible && tab.audible) && !isListed(s.neverSuspend, tab.url);
  if (!free(tab) || (s.keepUnsaved && (await hasUnsavedWork(tab.id)))) return;
  const now = await chrome.tabs.get(tab.id);
  if (free(now)) await suspend(now);
}

const suspendAllFree = async (tabs, s) => Promise.allSettled(tabs.map((tab) => suspendIfFree(tab, s)));

async function tick() {
  await ready;
  const s = await loadSettings();
  const tabs = await chrome.tabs.query({});
  await saveList(tabs);
  // Sleeping pages discard themselves; retry any the browser refused at the time.
  for (const tab of tabs) {
    if (isSuspended(tab) && !tab.active && !tab.discarded) chrome.tabs.discard(tab.id).catch(() => {});
  }

  if (IS_FIREFOX) {
    const open = new Set(tabs.map((tab) => (isSuspended(tab) ? parseSuspended(tab.url).url : tab.url)));
    await changeTyped((typed) => { for (const url in typed) if (!open.has(url)) delete typed[url]; });
  }

  // Chromium's lastAccessed is when a tab was opened, not when it was left, so also note who is active now.
  const { seen = {} } = await chrome.storage.local.get("seen");
  const now = Date.now();
  const next = {};
  for (const tab of tabs) {
    if (tab.active) next[tab.id] = now;
    else if (seen[tab.id] && isSuspendable(tab)) next[tab.id] = seen[tab.id];
  }
  await chrome.storage.local.set({ seen: next });

  if (!s.minutes || (s.keepOffline && !navigator.onLine)) return;
  const idleSince = now - s.minutes * 60_000;
  await suspendAllFree(tabs.filter((tab) => Math.max(tab.lastAccessed ?? now, next[tab.id] ?? 0) <= idleSince), s);
}

const ACTIONS = {
  suspend: async ({ tabId }) => suspend(await chrome.tabs.get(tabId)),
  suspendOthers: async ({ windowId }) => suspendAllFree(await chrome.tabs.query({ windowId }), await loadSettings()),
  wake: async ({ tabId }) => wake(await chrome.tabs.get(tabId)),
  wakeAll: async ({ windowId }) =>
    Promise.allSettled((await chrome.tabs.query({ windowId })).filter(isSuspended).map(wake)),
  takeTyped: ({ url }) => takeTyped(url),
  recover,
};

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  ACTIONS[message.action]?.(message).then((answer) => reply(answer ?? true), (error) => { console.error(error); reply(false); });
  return true;
});

chrome.alarms.onAlarm.addListener(tick);
chrome.runtime.onStartup.addListener(() => ready);

// Take an exact list right before an update closes the sleeping tabs.
chrome.runtime.onUpdateAvailable.addListener(async () => {
  await saveList(await chrome.tabs.query({}));
  chrome.runtime.reload();
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await chrome.contextMenus.removeAll();
  const { TAB } = chrome.contextMenus.ContextType; // Only Firefox lets extensions into the tab strip's menu.
  chrome.contextMenus.create({
    id: "suspend",
    title: t((await loadSettings()).lang, "suspend"),
    contexts: TAB ? ["all", TAB] : ["all"],
    documentUrlPatterns: ["http://*/*", "https://*/*"],
  });
  if (reason === "update") await recover();
  // Pages that were already open have no typing.js yet. Firefox adds it by itself.
  if (IS_FIREFOX) return;
  for (const tab of await chrome.tabs.query({ url: ["http://*/*", "https://*/*"], discarded: false })) {
    chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["typing.js"] }).catch(() => {});
  }
});

chrome.contextMenus.onClicked.addListener(async (_info, tab) => {
  // With several tabs selected, act on all of them, like the browser's own tab menu.
  const tabs = tab.highlighted ? await chrome.tabs.query({ windowId: tab.windowId, highlighted: true }) : [tab];
  await Promise.allSettled(tabs.map(suspend));
});

chrome.commands.onCommand.addListener(async () => {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab) await suspend(tab);
});
