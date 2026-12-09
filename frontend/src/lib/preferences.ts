import { tr } from "@/i18n";
import type { Preferences, ReadingFont, UiFont } from "@/types";

const CACHE_KEY = "study.prefs";

// Keep these stacks in sync with the inline script in index.html, which applies the cached
// choice before the app renders so there's no flash of the default font. Text is read through
// getters, in the current language.
export const READING_FONTS: Record<ReadingFont, { label: string; description: string; stack: string }> = {
  literata: {
    label: "Literata",
    get description() { return tr().shell.fonts.literataDescription; },
    stack: '"Literata Variable", Georgia, Cambria, serif',
  },
  instrument: {
    label: "Instrument Sans",
    get description() { return tr().shell.fonts.instrumentDescription; },
    stack: '"Instrument Sans Variable", ui-sans-serif, system-ui, sans-serif',
  },
  "system-serif": {
    get label() { return tr().shell.fonts.systemSerif; },
    get description() { return tr().shell.fonts.systemSerifDescription; },
    stack: 'Georgia, "Times New Roman", Times, serif',
  },
  "system-sans": {
    get label() { return tr().shell.fonts.systemSans; },
    get description() { return tr().shell.fonts.systemSansDescription; },
    stack: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  },
};

export const UI_FONTS: Record<UiFont, { label: string; stack: string }> = {
  instrument: {
    label: "Instrument Sans",
    stack: '"Instrument Sans Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  },
  system: {
    get label() { return tr().shell.fonts.system; },
    stack: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  },
};

export function applyPreferences(prefs: Preferences) {
  const root = document.documentElement.style;
  root.setProperty("--reading-font", READING_FONTS[prefs.readingFont ?? "literata"].stack);
  root.setProperty("--ui-font", UI_FONTS[prefs.uiFont ?? "instrument"].stack);
}

export function readCachedPreferences(): Preferences {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") as Preferences;
  } catch {
    return {};
  }
}

export function cachePreferences(prefs: Preferences) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(prefs));
  } catch {
    // storage unavailable - the server copy still applies on the next load
  }
}
