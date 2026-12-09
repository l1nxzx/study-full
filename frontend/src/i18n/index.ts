import { useSyncExternalStore } from "react";
import type { Locale as DateLocale } from "date-fns";
import { enUS } from "date-fns/locale/en-US";
import { sk as skDate } from "date-fns/locale/sk";
import { en, type Messages } from "./en";
import { sk } from "./sk";

/**
 * The interface languages. English is the source: every string is written in `en/` first and
 * `sk/` must have the same keys (TypeScript enforces it through `Messages`). See docs/I18N.md.
 */
export type Locale = "en" | "sk";
export const LOCALES: Locale[] = ["en", "sk"];
export type { Messages };

const MESSAGES: Record<Locale, Messages> = { en, sk };
const DATE_LOCALES: Record<Locale, DateLocale> = { en: enUS, sk: skDate };
const INTL_LOCALES: Record<Locale, string> = { en: "en-US", sk: "sk-SK" };

/** A choice made on this device (the switch on the sign-in pages, or Settings). */
export const LOCALE_STORAGE_KEY = "study.locale";

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "sk";
}

let current: Locale = "en";
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return current;
}

/** Switches the interface language. `remember` keeps it as this device's choice. */
export function setLocale(locale: Locale, { remember = false }: { remember?: boolean } = {}) {
  if (remember) {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // storage unavailable - the choice still applies until the page is closed
    }
  }
  if (locale === current) return;
  current = locale;
  document.documentElement.lang = locale;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current language; re-renders the component when it changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale);
}

/** The strings of the current language: `const t = useT(); t.common.save`. */
export function useT(): Messages {
  return MESSAGES[useLocale()];
}

/**
 * The strings of the current language, for code outside React components (helpers, toasts in
 * callbacks). Call it when the text is needed, never at module scope: a value read once at
 * import time would not follow a change of language.
 */
export function tr(): Messages {
  return MESSAGES[current];
}

/** The date-fns locale for `format`, `formatDistanceToNow` and friends. */
export function dateLocale(): DateLocale {
  return DATE_LOCALES[current];
}

/** The BCP 47 tag for `Intl` and `toLocaleString` ("en-US" or "sk-SK"). */
export function intlLocale(): string {
  return INTL_LOCALES[current];
}

/** A number written the local way: 1.5 in English, 1,5 in Slovak. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(INTL_LOCALES[current], options).format(value);
}
