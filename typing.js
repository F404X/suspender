// Remembers which fields the user typed in, so a tab with unsaved text is not suspended on its own.
var edited = globalThis.edited ?? new Set();
var onTyped = globalThis.onTyped ?? ((e) => {
  const field = e.composedPath()[0];
  if (e.isTrusted && !field.closest?.("[type=search], [role=search], [role=searchbox], [role=combobox]")) edited.add(field);
});
addEventListener("input", onTyped, { capture: true, passive: true });
addEventListener("submit", () => edited.clear(), { capture: true, passive: true });

// Firefox drops typed text when it unloads a tab (Chromium keeps it), so background.js stores it on disk.
// shortcut: covers standard fields of the main page only, extend it if rich editors or frames need it.
var formFields = () => [...document.querySelectorAll("input, textarea, select")];
var savable = ":not([type=password], [type=file], [type=hidden], [autocomplete^=cc-])";

var readTyped = () => {
  const all = formFields();
  return [...edited]
    .filter((field) => all.includes(field) && field.matches(savable))
    .map((field) => ({ index: all.indexOf(field), name: field.name, value: field.value, checked: field.checked }));
};

if (location.protocol.startsWith("http") && self === top && chrome.runtime.getURL("").startsWith("moz-extension:")) {
  addEventListener("load", async () => {
    if (performance.getEntriesByType("navigation")[0]?.type !== "back_forward") return;
    const saved = await chrome.runtime.sendMessage({ action: "takeTyped", url: location.href });
    const all = formFields();
    for (const { index, name, value, checked } of saved || []) {
      const field = all[index];
      if (!field?.matches(savable) || field.name !== name) continue;
      if (/^(checkbox|radio)$/.test(field.type)) field.checked = checked;
      else field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      edited.add(field);
    }
  }, { once: true });
}
