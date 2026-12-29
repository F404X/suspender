// Run with: node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { findMissing, isSuspendable, isSuspended, matchesRule, parseRule, parseSuspended, suspendedUrl } from "../core.js";

globalThis.chrome = { runtime: { getURL: (path) => `chrome-extension://id/${path}` } };

test("the sleeping address keeps the page's title and address intact", () => {
  const tab = { id: 7, title: "50% off & more #1 ü", url: "https://example.com/a?b=1&c=%20#d&e" };
  const url = suspendedUrl(tab);
  assert.ok(isSuspended({ url }));
  assert.deepEqual(parseSuspended(url), { tabId: 7, title: tab.title, url: tab.url });
});

test("only web addresses are accepted back", () => {
  assert.equal(parseSuspended("chrome-extension://id/suspended.html#url=javascript:alert(1)").url, null);
  assert.equal(parseSuspended("chrome-extension://id/suspended.html").url, null);
});

test("only loaded web pages can be suspended", () => {
  assert.ok(isSuspendable({ url: "https://example.com/" }));
  assert.ok(!isSuspendable({ url: "chrome://settings/" }));
  assert.ok(!isSuspendable({ url: "https://example.com/", pendingUrl: "https://example.org/" }));
});

test("rules are normalized", () => {
  assert.equal(parseRule(" https://www.Example.com/ "), "example.com");
  assert.equal(parseRule("*.example.com/docs"), "example.com/docs");
  assert.equal(parseRule("localhost:3000"), "localhost:3000");
  assert.equal(parseRule("not a site"), null);
});

test("rules match subdomains and path prefixes, not lookalikes", () => {
  assert.ok(matchesRule("example.com", "https://mail.example.com/x"));
  assert.ok(matchesRule("example.com/docs", "https://example.com/docs/1"));
  assert.ok(matchesRule("localhost", "http://localhost:3000/"));
  assert.ok(!matchesRule("example.com/docs", "https://example.com/blog"));
  assert.ok(!matchesRule("example.com", "https://notexample.com/"));
});

test("missing tabs are counted per copy", () => {
  const [a, b] = [{ url: "a" }, { url: "b" }];
  assert.deepEqual(findMissing([a, a, a, b], [a, b]), [a, a]);
});
