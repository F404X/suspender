import {
  isListed, isSuspendable, isSuspended, loadSettings, matchesRule, parseRule, parseSuspended, saveSettings,
} from "./core.js";
import { bindLangs, t, translatePage } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const TIMES = [0, 5, 15, 30, 60, 240];
let settings, tab;

for (const minutes of TIMES) {
  const label = document.createElement("label");
  label.append(
    Object.assign(document.createElement("input"), { type: "radio", name: "minutes", value: minutes }),
    document.createElement("span"),
  );
  $("times").append(label);
}

const timeName = (lang, minutes) =>
  !minutes ? t(lang, "never") : minutes < 60 ? `${minutes} ${t(lang, "min")}` : `${minutes / 60} ${t(lang, "hour")}`;

async function render() {
  const tabs = await chrome.tabs.query({});
  settings = await loadSettings();
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { lang } = settings;
  translatePage(lang);
  bindLangs(lang, render);
  // A custom time set on the settings page matches no chip.
  for (const el of document.querySelectorAll("[name=minutes]")) {
    el.checked = Number(el.value) === settings.minutes;
    el.nextSibling.textContent = timeName(lang, Number(el.value));
  }

  const asleep = tabs.filter(isSuspended);
  $("count").textContent = `${asleep.length} ${t(lang, "asleepOf")} ${tabs.length}`;
  $("wake-all").disabled = !asleep.some((other) => other.windowId === tab.windowId);

  const suspended = isSuspended(tab);
  $("main").disabled = !suspended && !isSuspendable(tab);
  $("main").textContent = t(lang, suspended ? "wakeThis" : $("main").disabled ? "cannotSuspend" : "suspendThis");

  const address = pageAddress();
  $("site-row").hidden = !address;
  if (!address) return;
  $("site").textContent = parseRule(new URL(address).host);
  $("listed").checked = isListed(settings.neverSuspend, address);
}

const pageAddress = () => (isSuspended(tab) ? parseSuspended(tab.url).url : isSuspendable(tab) ? tab.url : null);

async function run(work) {
  let ok = false;
  try {
    ok = (await work()) !== false;
  } catch (error) {
    console.error(error);
  }
  await render();
  $("error").hidden = ok;
}
const save = (patch) => run(() => saveSettings(patch));
const send = (action) => run(() => chrome.runtime.sendMessage({ action, tabId: tab.id, windowId: tab.windowId }));

$("main").addEventListener("click", async () => {
  await send(isSuspended(tab) ? "wake" : "suspend");
  if ($("error").hidden) close();
});
$("others").addEventListener("click", () => send("suspendOthers"));
$("wake-all").addEventListener("click", () => send("wakeAll"));
$("times").addEventListener("change", (e) => save({ minutes: Number(e.target.value) }));
$("listed").addEventListener("change", (e) => {
  const address = pageAddress();
  const others = settings.neverSuspend.filter((rule) => !matchesRule(rule, address));
  save({ neverSuspend: e.target.checked ? [...others, parseRule(new URL(address).host)] : others });
});
$("settings").addEventListener("click", async () => {
  await chrome.runtime.openOptionsPage();
  close();
});

await render();
