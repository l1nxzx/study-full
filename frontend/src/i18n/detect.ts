import { LOCALE_STORAGE_KEY, isLocale, setLocale, type Locale } from "./index";

// Which language to start in, before anything is rendered:
//   1. the account's choice, from the cached account preferences (signed in);
//   2. a choice made on this device (the switch on the sign-in pages, or Settings);
//   3. the visitor's country, from their IP address: Slovakia gets Slovak, everywhere else
//      English. Netlify's edge function `/_geo` (frontend/netlify/edge-functions/geo.ts) tells
//      us the country; the answer is cached on the device for a month;
//   4. when the country can't be found (local dev, offline): the browser's languages.
// Once the account is loaded, its saved language wins (see LocaleSync in App.tsx).

const GEO_CACHE_KEY = "study.geoLocale";
const GEO_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const GEO_TIMEOUT = 1200;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function cachedAccountLocale(): Locale | null {
  try {
    const prefs = JSON.parse(read("study.prefs") || "{}") as { language?: unknown };
    return isLocale(prefs.language) ? prefs.language : null;
  } catch {
    return null;
  }
}

function cachedGeoLocale(): Locale | null {
  try {
    const cached = JSON.parse(read(GEO_CACHE_KEY) || "null") as { locale?: unknown; at?: number } | null;
    if (cached && isLocale(cached.locale) && typeof cached.at === "number" && Date.now() - cached.at < GEO_MAX_AGE) return cached.locale;
  } catch {
    // unreadable cache - ask again
  }
  return null;
}

function browserLocale(): Locale {
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  return languages.some((l) => l?.toLowerCase().startsWith("sk")) ? "sk" : "en";
}

async function geoLocale(): Promise<Locale | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), GEO_TIMEOUT);
  try {
    const res = await fetch("/_geo", { signal: controller.signal, cache: "no-store" });
    if (!res.ok || !res.headers.get("content-type")?.includes("json")) return null;
    const body = (await res.json()) as { country?: unknown };
    if (typeof body.country !== "string" || !body.country) return null;
    const locale: Locale = body.country.toUpperCase() === "SK" ? "sk" : "en";
    try {
      localStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ locale, at: Date.now() }));
    } catch {
      // storage unavailable - asked again next time
    }
    return locale;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Sets the starting language. Waits for the country lookup only on a first visit with nothing
 * saved (at most ~1 s), so later launches start at once.
 */
export async function initLocale(): Promise<void> {
  const saved = cachedAccountLocale() ?? (isLocale(read(LOCALE_STORAGE_KEY)) ? (read(LOCALE_STORAGE_KEY) as Locale) : null) ?? cachedGeoLocale();
  if (saved) {
    setLocale(saved);
    document.documentElement.lang = saved;
    return;
  }
  const locale = (await geoLocale()) ?? browserLocale();
  setLocale(locale);
  document.documentElement.lang = locale;
}
