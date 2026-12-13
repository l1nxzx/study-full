import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { LanguageSwitch } from "@/components/shared/LanguageSwitch";
import { useT } from "@/i18n";
import { ServiceStatusBanner } from "@/components/layout/ServiceStatusBanner";

// Sign-in and sign-up share one quiet frame: the name, one sentence, the form.
export function AuthLayout({
  title,
  description,
  children,
  footer,
  wide,
  hideLanguage,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
  /** A guide with pictures (adding your timetable) needs more room than a form. */
  wide?: boolean;
  /** The page itself asks for the language (welcome). */
  hideLanguage?: boolean;
}) {
  const t = useT();
  return (
    <>
    <ServiceStatusBanner only={["signups", "writes"]} />
    <div className="flex min-h-dvh flex-col bg-canvas px-5 py-10 sm:items-center sm:justify-center">
      <div className={wide ? "w-full sm:max-w-[34rem]" : "w-full sm:max-w-[22rem]"}>
        <div className="mb-14 flex items-center justify-between gap-4 sm:mb-10">
          <p className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-fg">Study</p>
          {!hideLanguage && <LanguageSwitch />}
        </div>
        <h1 className="page-title">{title}</h1>
        <p className="mt-1 text-sm text-fg-muted">{description}</p>
        <div className="mt-8">{children}</div>
        {footer && <p className="mt-8 border-t border-rule pt-5 text-[0.8125rem] text-fg-muted">{footer}</p>}
        <p className="mt-6 flex gap-4 text-xs text-fg-faint">
          <Link to="/privacy" className="hover:text-fg-muted">
            {t.legal.privacy}
          </Link>
          <Link to="/terms" className="hover:text-fg-muted">
            {t.legal.terms}
          </Link>
          <Link to="/support" className="hover:text-fg-muted">
            {t.support.link}
          </Link>
        </p>
      </div>
    </div>
    </>
  );
}
