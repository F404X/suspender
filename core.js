export const IS_FIREFOX = globalThis.location?.protocol === "moz-extension:";

export const DEFAULTS = {
  lang: "en",
  minutes: 30, // 0 turns automatic suspension off
  keepPinned: true,
  keepAudible: true,
  keepUnsaved: true,
  keepOffline: true,
  neverSuspend: [],
  wakeOnOpen: false,
  showPage: true,
  titleMark: "",
  wakeSeconds: 0.5,
};

export const TITLE_MARKS = [
  "ᶻ𝘇𐰁", "zzz", "(＿ ＿*) Z z z", "(＿ ＿*)", "(ᴗ˳ᴗ)ᶻ𝗓𐰁", "(ᴗ˳ᴗ)", ".✦ ݁˖", "⏾⋆.˚", "☾",
];

export const loadSettings = () => chrome.storage.local.get(DEFAULTS);
export const saveSettings = (patch) => chrome.storage.local.set(patch);

const page = () => chrome.runtime.getURL("suspended.html");

export const isSuspended = (tab) => Boolean(tab.url?.startsWith(page() + "#"));

// A pending navigation has no history entry yet, so there would be nothing to go back to.
export const isSuspendable = (tab) => /^https?:/.test(tab.url ?? "") && !tab.pendingUrl;

// Everything the sleeping page needs lives in its address, which the browser keeps in its session file on disk.
export const suspendedUrl = (tab) =>
  `${page()}#${new URLSearchParams({ tab: tab.id, title: tab.title ?? "", url: tab.url })}`;

export function parseSuspended(address) {
  const params = new URLSearchParams(new URL(address).hash.slice(1));
  const url = params.get("url") ?? "";
  return { tabId: Number(params.get("tab")), title: params.get("title") || url, url: /^https?:\/\//.test(url) ? url : null };
}

/** Turns what the user typed into "host[:port][/path]", or null when it is not an address. */
export function parseRule(text) {
  try {
    const url = new URL("https://" + text.trim().replace(/^[a-z]+:\/\//i, "").replace(/^(\*\.|www\.)/i, ""));
    return url.host + (url.pathname + url.search).replace(/^\/$/, "");
  } catch {
    return null;
  }
}

export function matchesRule(rule, address) {
  const url = new URL(address);
  const slash = rule.indexOf("/");
  const host = slash < 0 ? rule : rule.slice(0, slash);
  const path = slash < 0 ? "/" : rule.slice(slash);
  return [url.host, url.hostname].some((h) => h === host || h.endsWith("." + host)) &&
    (url.pathname + url.search).startsWith(path);
}

export const isListed = (rules, address) => rules.some((rule) => matchesRule(rule, address));

/** Entries of `saved` that no open tab accounts for; repeated addresses count separately. */
export function findMissing(saved, tabs) {
  const open = new Map();
  for (const { url } of tabs) open.set(url, (open.get(url) ?? 0) + 1);
  return saved.filter(({ url }) => {
    const left = open.get(url) ?? 0;
    open.set(url, left - 1);
    return left <= 0;
  });
}

export async function loadMissing() {
  const { lost = [] } = await chrome.storage.local.get("lost");
  return findMissing(lost, await chrome.tabs.query({}));
}
