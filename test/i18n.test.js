import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { t } from "../i18n.js";

test("every language in the pickers translates every English text", () => {
  const source = readFileSync(new URL("../i18n.js", import.meta.url), "utf8");
  const keys = [...source.split("\n  ru:")[0].matchAll(/^    (\w+):/gm)].map((match) => match[1]);
  for (const page of ["popup.html", "options.html"]) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), "utf8");
    const langs = [...html.matchAll(/name="lang" value="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(langs, ["en", "ru", "es", "pt-BR"]);
    for (const lang of langs) for (const key of keys) assert.ok(t(lang, key), `${lang}.${key}`);
  }
});
