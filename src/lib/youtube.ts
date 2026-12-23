const VIDEO_ID = /^[\w-]{11}$/;
const HOSTS = new Set(["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"]);
const PATHS = new Set(["embed", "shorts", "live", "v"]);

/** The video id of a YouTube link (watch, youtu.be, embed, shorts, live), else null. */
export function youtubeId(value: string | null | undefined): string | null {
  let url: URL;
  try {
    url = new URL((value ?? "").trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^www\./, "");
  const segments = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined = null;
  if (host === "youtu.be") id = segments[0];
  else if (HOSTS.has(host)) id = segments.length > 1 && PATHS.has(segments[0]) ? segments[1] : url.searchParams.get("v");
  return id && VIDEO_ID.test(id) ? id : null;
}

/** The URL of an uploaded video file (mp4 / webm), else null. The storefront plays only those on our media host. */
export function videoFileUrl(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  return /^https:\/\/[^\s?#]+\.(?:mp4|webm)$/i.test(text) ? text : null;
}

/** What an intro video field stores: a YouTube link in its short form, or a Bunny GUID or uploaded video's URL as it is. */
export function introVideoValue(value: string): string | null {
  const id = youtubeId(value);
  return id ? `https://www.youtube.com/watch?v=${id}` : value.trim() || null;
}
