/**
 * Proxy the admin API through the Pages origin so its HttpOnly cookies stay first-party.
 *
 * This is a same-origin door, not a general proxy. Every request must stay on the configured API
 * target; browser Origin/Sec-Fetch metadata must prove it came from this exact admin origin before
 * an unsafe request is forwarded. The path is validated separately because URL path resolution can
 * otherwise turn a crafted path (`..//host`) into another origin.
 */

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function deny(status, message, requestUrl) {
  const response = new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
  return withSecurityHeaders(response, requestUrl);
}

export function withSecurityHeaders(response, requestUrl) {
  const headers = response.headers;
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "same-origin");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  if (requestUrl?.protocol === "https:") {
    headers.set("strict-transport-security", "max-age=63072000; includeSubDomains");
  }
  return response;
}

/** Reject paths that could escape the API prefix or change origin during URL resolution. */
export function isSafeApiPath(pathname) {
  if (!pathname.startsWith("/api/") || pathname.includes("\\") || pathname.includes("\0")) return false;
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  if (!decoded.startsWith("/api/") || decoded.includes("\\") || decoded.includes("\0")) return false;
  if (decoded.includes("//")) return false;
  const segments = decoded.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) return false;
  return true;
}

/** A browser request is same-origin only when its Origin and fetch metadata agree with this site. */
export function isSameOriginRequest(request, requestUrl) {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).origin === requestUrl.origin;
    } catch {
      return false;
    }
  }
  // Unsafe methods must carry proof. Leaving GET/HEAD without an Origin keeps non-browser health
  // checks and same-origin navigation usable; a browser cross-site form still has an Origin.
  return !UNSAFE_METHODS.has(request.method.toUpperCase());
}

export function buildUpstreamUrl(envTarget, requestUrl) {
  const target = new URL(envTarget);
  const clientUrl = new URL(requestUrl);
  const basePath = target.pathname === "/" ? "" : target.pathname.replace(/\/$/, "");
  const upstreamUrl = new URL(target.origin);
  upstreamUrl.pathname = `${basePath}${clientUrl.pathname}`;
  upstreamUrl.search = clientUrl.search;
  if (upstreamUrl.origin !== target.origin) {
    throw new Error("Upstream origin changed");
  }
  return { target, clientUrl, upstreamUrl };
}

export async function onRequest({ request, env }) {
  if (!env.API_PROXY_TARGET) {
    return deny(503, "API_PROXY_TARGET is not configured", new URL(request.url));
  }

  let clientUrl;
  try {
    clientUrl = new URL(request.url);
    if (!(["http:", "https:"].includes(clientUrl.protocol) && clientUrl.hostname)) {
      throw new Error("Invalid request URL");
    }
  } catch {
    return deny(400, "Invalid request URL");
  }

  if (!isSafeApiPath(clientUrl.pathname)) {
    return deny(400, "Invalid API path", clientUrl);
  }
  if (!isSameOriginRequest(request, clientUrl)) {
    return deny(403, "Cross-site request blocked", clientUrl);
  }

  let target;
  let upstreamUrl;
  try {
    target = new URL(env.API_PROXY_TARGET);
    if (
      !["http:", "https:"].includes(target.protocol) ||
      !target.hostname ||
      target.username ||
      target.password
    ) {
      throw new Error("Invalid proxy target");
    }
    ({ upstreamUrl } = buildUpstreamUrl(env.API_PROXY_TARGET, request.url));
  } catch {
    return deny(503, "API_PROXY_TARGET must be an HTTP(S) URL", clientUrl);
  }

  const upstreamRequest = new Request(upstreamUrl, request);
  upstreamRequest.headers.delete("host");

  let upstream;
  try {
    upstream = await fetch(upstreamRequest, { redirect: "manual" });
  } catch {
    return deny(502, "Upstream API unavailable", clientUrl);
  }
  const response = new Response(upstream.body, upstream);

  // Keep framework slash redirects on this origin so cookies continue to be sent.
  const location = response.headers.get("location");
  if (location) {
    const redirectUrl = new URL(location, upstreamUrl);
    if (redirectUrl.origin === target.origin) {
      redirectUrl.protocol = clientUrl.protocol;
      redirectUrl.host = clientUrl.host;
      response.headers.set("location", redirectUrl.toString());
    }
  }

  return withSecurityHeaders(response, clientUrl);
}
