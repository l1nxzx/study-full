import { LOCALES, setLocale, useLocale, useT } from "@/i18n";
import { cn } from "@/lib/utils";

// The quiet language switch on the pages seen before signing in (where Settings isn't
// available). The choice is kept on this device; once signed in, Settings saves it to the account.
export function LanguageSwitch({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t.common.language} className={cn("flex items-center gap-1 text-[0.8125rem]", className)}>
      {LOCALES.map((l, i) => (
        <span key={l} className="flex items-center gap-1">
          {i > 0 && (
            <span aria-hidden className="text-fg-faint">
              ·
            </span>
          )}
          <button
            type="button"
            role="radio"
            aria-checked={locale === l}
            lang={l}
            onClick={() => setLocale(l, { remember: true })}
            className={cn("rounded-sm px-1 py-0.5 transition-colors", locale === l ? "text-fg" : "text-fg-faint hover:text-fg-muted")}
          >
            {t.common.languageNames[l]}
          </button>
        </span>
      ))}
    </div>
  );
}
