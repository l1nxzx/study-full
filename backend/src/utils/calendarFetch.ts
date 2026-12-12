// Downloading a timetable link safely: only an EduPage calendar address over https (so the server
// can't be pointed at anything else, inside or outside), with a time limit and a size limit, and
// redirects followed only within EduPage.

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

/** The link as an https URL on an edupage.org host, or null. webcal:// is read as https://. */
export function edupageCalendarUrl(raw: string): URL | null {
  const value = raw.trim().replace(/^webcal:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (host !== "edupage.org" && !host.endsWith(".edupage.org")) return null;
  return url;
}

export class CalendarFetchError extends Error {}

export async function fetchCalendarText(raw: string): Promise<string> {
  const first = edupageCalendarUrl(raw);
  if (!first) throw new CalendarFetchError("Only EduPage calendar links can be used.");
  let url: URL = first;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    for (let hop = 0; ; hop++) {
      const res = await fetch(url, { redirect: "manual", signal: controller.signal, headers: { accept: "text/calendar, text/plain, */*" } });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        const target: URL | null = next ? edupageCalendarUrl(new URL(next, url).toString()) : null;
        if (!target || hop >= MAX_REDIRECTS) throw new CalendarFetchError("Could not fetch the calendar feed");
        url = target;
        continue;
      }
      if (!res.ok || !res.body) throw new CalendarFetchError(`Could not fetch the calendar feed (${res.status})`);
      const declared = Number(res.headers.get("content-length") ?? 0);
      if (declared > MAX_BYTES) throw new CalendarFetchError("The calendar is too large.");
      // Read it in pieces, stopping as soon as it's too large.
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          controller.abort();
          throw new CalendarFetchError("The calendar is too large.");
        }
        chunks.push(value);
      }
      return Buffer.concat(chunks).toString("utf8");
    }
  } catch (err) {
    if (err instanceof CalendarFetchError) throw err;
    throw new CalendarFetchError(controller.signal.aborted ? "The calendar took too long to load." : "Could not fetch the calendar feed");
  } finally {
    clearTimeout(timer);
  }
}
