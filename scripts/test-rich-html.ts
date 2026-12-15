import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://admin.emasteryacademy.com/",
});

// DOMPurify binds to a window when its module is evaluated. Install the test DOM first, then load
// the app's policy through a dynamic import so the real production configuration is exercised.
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Node: dom.window.Node,
  Element: dom.window.Element,
  HTMLElement: dom.window.HTMLElement,
});

const { sanitizeRichHtml } = await import("../src/components/ui/rich-html-policy");

const clean = sanitizeRichHtml(
  '<h2 class="title">Heading</h2><p style="text-align:right"><strong>ok</strong></p>',
);
assert.match(clean, /<h2 class="title">Heading<\/h2>/);
assert.match(clean, /<strong>ok<\/strong>/);
assert.match(clean, /style="text-align:right"/);

const hostile = sanitizeRichHtml(
  '<p onclick="alert(1)">safe</p>' +
    '<script>window.__xss=1</script>' +
    '<img src="x" onerror="window.__xss=2">' +
    '<a href="javascript:alert(3)">bad</a>' +
    '<iframe srcdoc="<script>alert(4)</script>"></iframe>' +
    '<svg onload="alert(5)"></svg>' +
    '<form action="https://evil.example"><input name="x"></form>' +
    '<style>body{background:url(https://evil.example/x)}</style>',
);
assert.doesNotMatch(hostile, /<script|<iframe|<svg|<form|<input|<style/i);
assert.doesNotMatch(hostile, /onclick|onerror|onload|javascript:/i);
assert.match(hostile, /safe/);

console.log("rich HTML sanitizer: ok");
