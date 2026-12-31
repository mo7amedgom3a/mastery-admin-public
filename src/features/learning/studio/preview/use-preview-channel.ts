import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";

import {
  PREVIEW_TOKEN_REFRESH_MS,
  previewTokenQueries,
  withPreviewToken,
  type PreviewTarget,
} from "@/lib/api/system/preview-tokens";

/*
 * A storefront page (mastery-front `/preview/*`) in an iframe, driven by postMessage. The frame says `ready`, then
 * the admin posts its draft on every change (throttled). Messages are only sent to, and accepted from, the
 * storefront origin. The storefront 404s a preview without the admin's short-lived `?token=` (SEC-15), so the
 * frame loads only once a token for `target` is in hand; it is refreshed before it expires (the frame reloads and
 * gets the draft again on its next `ready`).
 */

export const STOREFRONT_ORIGIN: string =
  (import.meta.env.VITE_STOREFRONT_ORIGIN as string | undefined) ?? "http://localhost:3000";
const THROTTLE_MS = 150;

export type PreviewDevice = "desktop" | "mobile";

type FromPreview = { source: "mastery-preview"; type: string } & Record<string, unknown>;

/** Something the framed page asks its admin for (other than the handshake); `post` answers it. */
export type PreviewRequestHandler = (data: Record<string, unknown>, post: (data: Record<string, unknown>) => void) => void;

export type PreviewChannel = {
  frameRef: RefObject<HTMLIFrameElement | null>;
  url: string;
  ready: boolean;
  /** The preview token request failed (no read scope, or previews are not configured on the backend). */
  tokenError: unknown;
  /** The storefront never said `ready`: it is down or does not allow framing. */
  blocked: boolean;
  /** Posts a one-off message (e.g. scroll) once the frame is ready. */
  post: (data: Record<string, unknown>) => void;
  /** Remounts the frame and re-arms the handshake (the retry action of the unreachable state). */
  reload: () => void;
  /** The frame reported `load`: ask it for a fresh `ready` in case the first ones were missed. */
  notifyLoaded: () => void;
};

/** The storefront `/preview/...` URL for `path`, with `token` (and an optional cache-busting nonce). */
export function storefrontPreviewUrl(path: string, token: string, nonce = 0): string {
  const url = withPreviewToken(`${STOREFRONT_ORIGIN.replace(/\/$/, "")}${path}`, token);
  if (nonce <= 0) return url;
  const parsed = new URL(url);
  parsed.searchParams.set("preview", String(nonce));
  return parsed.toString();
}

/**
 * Connects to `/preview/{path}` and re-posts `message` (memoize it) whenever it changes. `target` is the draft the
 * preview token is issued for (kind + key). `onRequest` gets every other message of the framed page.
 */
export function usePreviewChannel(
  path: string,
  message: Record<string, unknown> | null,
  target: PreviewTarget,
  onRequest?: PreviewRequestHandler,
): PreviewChannel {
  const [nonce, setNonce] = useState(0);
  // An unsaved item has no key yet; the API needs one (the framed pages are driven by postMessage anyway).
  const tokenTarget = target.key.trim() ? target : { kind: target.kind, key: "draft" };
  const tokenQuery = useQuery({ ...previewTokenQueries.token(tokenTarget), refetchInterval: PREVIEW_TOKEN_REFRESH_MS });
  const token = tokenQuery.data?.token ?? null;
  const url = token ? storefrontPreviewUrl(path, token, nonce) : "about:blank";
  const origin = new URL(STOREFRONT_ORIGIN).origin;
  const frame = useRef<HTMLIFrameElement>(null);
  // The URL whose page said `ready`: a new URL (first token, refreshed token, retry) is a new page.
  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const ready = readyUrl !== null && readyUrl === url;
  const urlRef = useRef(url);
  // Bumped on every `ready`, so a reloaded frame gets the current draft again.
  const [handshake, setHandshake] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const readyRef = useRef(false);
  const last = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const request = useRef(onRequest);
  useEffect(() => {
    request.current = onRequest;
  }, [onRequest]);

  useEffect(() => {
    const onMessage = (event: MessageEvent<FromPreview>) => {
      if (event.origin !== origin || event.data?.source !== "mastery-preview") return;
      if (event.data.type === "ready") {
        readyRef.current = true;
        setReadyUrl(urlRef.current);
        setHandshake((n) => n + 1);
      } else if (event.data.type !== "rendered" && event.source === frame.current?.contentWindow) {
        // Only the frame this hook drives: another preview on the page has its own channel.
        request.current?.(event.data, (data) => frame.current?.contentWindow?.postMessage({ source: "mastery-studio", ...data }, origin));
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [origin]);

  // A new URL is a new page: wait for its handshake again.
  useEffect(() => {
    urlRef.current = url;
    if (!token) return;
    readyRef.current = false;
    const watchdog = window.setTimeout(() => setBlocked(!readyRef.current), 10000);
    return () => window.clearTimeout(watchdog);
  }, [url, token]);

  const post = useCallback(
    (data: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ source: "mastery-studio", ...data }, origin),
    [origin],
  );

  useEffect(() => {
    if (!ready || !message) return;
    const send = () => {
      last.current = Date.now();
      post(message);
    };
    window.clearTimeout(timer.current);
    const wait = THROTTLE_MS - (Date.now() - last.current);
    if (wait <= 0) send();
    else timer.current = window.setTimeout(send, wait);
    return () => window.clearTimeout(timer.current);
  }, [ready, handshake, message, post]);

  const refetchToken = tokenQuery.refetch;
  const reload = useCallback(() => {
    readyRef.current = false;
    setReadyUrl(null);
    setBlocked(false);
    setHandshake(0);
    setNonce((value) => value + 1);
    // A retry gets a fresh token too: the old one may have expired or failed.
    void refetchToken();
  }, [refetchToken]);

  const notifyLoaded = useCallback(() => {
    if (!token) return;
    // A late load means the watchdog may already have shown the unreachable state; the frame can
    // still connect, so clear it and explicitly ask for the handshake.
    setBlocked(false);
    frame.current?.contentWindow?.postMessage({ source: "mastery-studio", type: "hello" }, origin);
  }, [origin, token]);

  return {
    frameRef: frame,
    url,
    ready,
    tokenError: tokenQuery.error,
    blocked: blocked || tokenQuery.isError,
    post,
    reload,
    notifyLoaded,
  };
}
