import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

import {
  buildUpstreamUrl,
  isSafeApiPath,
  isSameOriginRequest,
  onRequest,
} from "../functions/api/[[path]].js";

test("API paths with origin-changing segments are rejected", () => {
  for (const path of [
    "/api/..//evil.example/x",
    "/api/%2e%2e/%2e%2e//evil.example/x",
    "/api//evil.example/x",
    "//evil.example/x",
    "/api/%5cevil",
  ]) {
    assert.equal(isSafeApiPath(path), false, path);
  }
  assert.equal(isSafeApiPath("/api/v1/admin/orders"), true);
});

test("upstream URL remains on the configured target even for hostile path input", () => {
  const { upstreamUrl } = buildUpstreamUrl(
    "https://api.example.test",
    "https://admin.example.test/api/..//evil.example/x",
  );
  assert.equal(upstreamUrl.origin, "https://api.example.test");
});

test("unsafe browser requests require an exact same-origin Origin", () => {
  const url = new URL("https://admin.example.test/api/v1/admin/auth/login");
  assert.equal(
    isSameOriginRequest(new Request(url, { method: "POST", headers: { Origin: url.origin } }), url),
    true,
  );
  assert.equal(
    isSameOriginRequest(new Request(url, { method: "POST", headers: { Origin: "https://evil.test" } }), url),
    false,
  );
  assert.equal(isSameOriginRequest(new Request(url, { method: "POST" }), url), false);
  assert.equal(isSameOriginRequest(new Request(url, { method: "GET" }), url), true);
  assert.equal(
    isSameOriginRequest(
      new Request(url, { method: "GET", headers: { "Sec-Fetch-Site": "cross-site" } }),
      url,
    ),
    false,
  );
});

test("cross-site unsafe request is blocked before it reaches the API", async () => {
  let calls = 0;
  const upstream = createServer((_request, response) => {
    calls += 1;
    response.end("{}");
  });
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = upstream.address();
    const response = await onRequest({
      request: new Request("https://admin.example.test/api/v1/admin/auth/login", {
        method: "POST",
        headers: { Origin: "https://evil.example.test" },
        body: "{}",
      }),
      env: { API_PROXY_TARGET: `http://127.0.0.1:${port}` },
    });
    assert.equal(response.status, 403);
    assert.equal(calls, 0);
  } finally {
    await new Promise((resolve) => upstream.close(resolve));
  }
});

test("same-origin request is forwarded to the configured API and keeps security headers", async () => {
  let seenPath = "";
  let seenCookie = "";
  const upstream = createServer((request, response) => {
    seenPath = request.url;
    seenCookie = request.headers.cookie ?? "";
    response.setHeader("content-type", "application/json");
    response.setHeader("set-cookie", "b2c_admin_access_token=example; HttpOnly");
    response.end(JSON.stringify({ ok: true }));
  });
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = upstream.address();
    const response = await onRequest({
      request: new Request("https://admin.example.test/api/v1/admin/orders?limit=2", {
        method: "POST",
        headers: {
          Origin: "https://admin.example.test",
          Cookie: "b2c_admin_access_token=example",
        },
        body: "{}",
      }),
      env: { API_PROXY_TARGET: `http://127.0.0.1:${port}` },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(seenPath, "/api/v1/admin/orders?limit=2");
    assert.equal(seenCookie, "b2c_admin_access_token=example");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.match(response.headers.get("set-cookie") ?? "", /b2c_admin_access_token/);
  } finally {
    await new Promise((resolve) => upstream.close(resolve));
  }
});
