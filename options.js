import { TITLE_MARKS, isSuspended, loadMissing, loadSettings, parseRule, parseSuspended, saveSettings } from "./core.js";
import { bindLangs, t, translatePage } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const settings = await loadSettings();
const { lang } = settings;
translatePage(lang);
bindLangs(lang, () => location.reload());

for (const id of ["minutes", "wakeSeconds"]) {
  $(id).value = settings[id];
  $(id).addEventListener("change", (e) => {
    if (e.target.reportValidity()) saveSettings({ [id]: e.target.valueAsNumber });
  });
}

for (const mark of TITLE_MARKS) $("titleMark").add(new Option(mark));
$("titleMark").value = settings.titleMark;
$("titleMark").addEventListener("change", (e) => saveSettings({ titleMark: e.target.value }));

for (const el of document.querySelectorAll(".switch")) {
  el.checked = settings[el.id];
  el.addEventListener("change", () => saveSettings({ [el.id]: el.checked }));
}

$("rules").value = settings.neverSuspend.join("\n");
$("rules").addEventListener("input", () => { $("rules-done").textContent = ""; });
$("rules-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const lines = $("rules").value.split("\n").filter((line) => line.trim());
  const bad = lines.filter((line) => !parseRule(line));
  $("rules-error").hidden = !bad.length;
  $("rules-error").textContent = `${t(lang, "badRules")} ${bad.join(", ")}`;
  if (bad.length) return;
  const neverSuspend = [...new Set(lines.map(parseRule))];
  await saveSettings({ neverSuspend });
  $("rules").value = neverSuspend.join("\n");
  $("rules-done").textContent = t(lang, "saved");
});

async function renderSafety() {
  const [asleep, missing] = [(await chrome.tabs.query({})).filter(isSuspended), await loadMissing()];
  $("copy").textContent = `${t(lang, "copyList")} (${asleep.length})`;
  $("copy").disabled = !asleep.length;
  $("recover").textContent = `${t(lang, "recover")} (${missing.length})`;
  $("recover-block").hidden = !missing.length;
}

$("copy").addEventListener("click", async () => {
  const asleep = (await chrome.tabs.query({})).filter(isSuspended);
  await navigator.clipboard.writeText(asleep.map((tab) => parseSuspended(tab.url).url).join("\n"));
  $("copy-done").textContent = t(lang, "copied");
});
$("recover").addEventListener("click", async () => {
  $("recover").disabled = true;
  await chrome.runtime.sendMessage({ action: "recover" });
  $("recover").disabled = false;
  await renderSafety();
});
addEventListener("focus", renderSafety);
await renderSafety();
