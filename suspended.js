import { IS_FIREFOX, loadSettings, parseSuspended } from "./core.js";
import { t } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const { tabId, title, url } = parseSuspended(location.href);
const [settings, self] = await Promise.all([loadSettings(), chrome.tabs.getCurrent()]);
const { lang } = settings;

// history.state is saved with the session. The real page is one step back only in the tab that was
// suspended; a bookmarked or reopened sleeping page has something else, or nothing, behind it.
const state = history.state ?? { canGoBack: tabId === self.id, slept: false };
const remember = () => history.replaceState(state, "");
remember();

document.documentElement.lang = lang;
document.title = (settings.titleMark ? `${settings.titleMark} ` : "") + title;
document.documentElement.style.setProperty("--wake", `${settings.wakeSeconds}s`);
$("title").textContent = title;
$("url").textContent = url;
$("page").hidden = !settings.showPage || !url;
$("hint").textContent = t(lang, url ? "sleepClick" : "brokenLink");

async function showIcon() {
  if (!url) return;
  const key = `icon:${new URL(url).host}`;
  const href = IS_FIREFOX
    ? (await chrome.storage.local.get(key))[key]
    : chrome.runtime.getURL(`_favicon/?${new URLSearchParams({ pageUrl: url, size: 32 })}`);
  if (href) document.head.append(Object.assign(document.createElement("link"), { rel: "icon", href }));
}

let waking = false;
function wake() {
  if (waking || !url) return;
  waking = true;
  $("wake").getBoundingClientRect(); // Settles the folded logo first, so it also unfolds when waking on load.
  $("wake").classList.add("sleep--awake");
  $("hint").textContent = t(lang, "waking");
  // Let the logo unfold (--wake in style.css) before leaving. Going back lets the browser restore scroll and form fields.
  setTimeout(() => (state.canGoBack ? history.back() : location.replace(url)), settings.wakeSeconds * 1000);
}

// Out of sight, drop even this page: the browser then keeps only the tab's entry in the strip.
function sleep() {
  state.slept = true;
  remember();
  // The delay lets the browser pick up the title and icon first.
  setTimeout(() => document.hidden && !waking && chrome.tabs.discard(self.id), 1000);
}

function onVisibility() {
  if (document.hidden) sleep();
  else if (settings.wakeOnOpen && state.slept) wake();
}

$("wake").addEventListener("click", wake);
document.addEventListener("visibilitychange", onVisibility);
// Coming back with the Forward button may show this page from memory, still lit up.
addEventListener("pageshow", (e) => e.persisted && location.reload());

const order = `wake:${self.id}`;
if ((await chrome.storage.session.get(order))[order]) {
  await chrome.storage.session.remove(order);
  wake();
} else {
  await showIcon();
  onVisibility();
}
