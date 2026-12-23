import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");

const indexHtml = read("index.html");
assert.doesNotMatch(
  indexHtml,
  /<script(?![^>]*\bsrc=)[^>]*>/i,
  "index.html must not contain inline scripts",
);
assert.doesNotMatch(indexHtml, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
const themeScript = read("public/theme-bootstrap.js");
assert.match(themeScript, /localStorage\.getItem\("admin\.theme"\)/);

const headers = read("public/_headers");
for (const directive of [
  "Content-Security-Policy:",
  "script-src 'self'",
  "script-src-attr 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "Strict-Transport-Security:",
  "X-Frame-Options: DENY",
]) {
  assert.ok(headers.includes(directive), `_headers is missing ${directive}`);
}

// The Course Studio and lab previews frame the storefront: an origin missing here is a blank preview in production.
const frameSrc = /frame-src ([^;]+);/.exec(headers)?.[1].split(/\s+/) ?? [];
const storefront = process.env.VITE_STOREFRONT_ORIGIN || "https://emasteryacademy.com";
if (storefront.startsWith("https://")) {
  const { origin } = new URL(storefront);
  assert.ok(frameSrc.includes(origin), `_headers frame-src does not allow the storefront ${origin}: previews would be blocked`);
}

if (process.argv.includes("--dist")) {
  assert.ok(existsSync(join(root, "dist")), "dist/ is missing; run npm run build first");
  const distHeaders = read("dist/_headers");
  assert.match(distHeaders, /Content-Security-Policy:/);
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else assert.ok(!entry.endsWith(".map"), `source map shipped: ${path}`);
    }
  };
  walk(join(root, "dist"));
}

console.log("admin security configuration: ok");
