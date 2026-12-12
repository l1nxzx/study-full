import { ArrowLeft } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { LanguageSwitch } from "@/components/shared/LanguageSwitch";
import { useT } from "@/i18n";
import type { LegalSection } from "@/i18n/en/legal";
import { formatDateLong } from "@/lib/date";
import { LEGAL_VERSION, OPERATOR } from "@/lib/legal";

// The Privacy policy and the Terms of use: open to everyone, signed in or not (sign-up links here).
export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const t = useT();
  const l = t.legal;
  const navigate = useNavigate();
  const sections: LegalSection[] = kind === "privacy" ? l.privacySections : l.termsSections;

  return (
    <div className="min-h-dvh bg-canvas px-5 py-8 sm:py-12">
      <article className="mx-auto w-full max-w-[40rem]">
        <div className="mb-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
            className="-ml-2 flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-fg-muted transition-colors hover:bg-tint hover:text-fg"
          >
            <ArrowLeft className="size-4" />
            {l.back}
          </button>
          <LanguageSwitch />
        </div>
        <h1 className="page-title">{kind === "privacy" ? l.privacy : l.terms}</h1>
        <p className="mt-1 text-sm text-fg-muted">{l.updated(formatDateLong(LEGAL_VERSION))}</p>

        <div className="mt-8 space-y-8 text-[0.9375rem] leading-relaxed text-fg">
          {sections.map((s) => (
            <section key={s.title}>
              <h2 className="mb-2 text-base font-semibold text-fg">{s.title}</h2>
              {s.paragraphs?.map((p) => (
                <p key={p} className="mb-2 text-fg-muted">
                  {p}
                </p>
              ))}
              {s.items && (
                <ul className="list-disc space-y-1.5 pl-5 text-fg-muted marker:text-fg-faint">
                  {s.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <section className="border-t border-rule pt-6">
            <h2 className="mb-2 text-base font-semibold text-fg">{l.operatorTitle}</h2>
            <p className="mb-2 text-fg-muted">{l.operatorBody}</p>
            <p className="text-fg">
              {OPERATOR.name}, {OPERATOR.place}
              <br />
              {l.operatorContact}:{" "}
              <a href={`mailto:${OPERATOR.email}`} className="text-accent underline-offset-4 hover:underline">
                {OPERATOR.email}
              </a>
            </p>
          </section>

          <p className="text-sm text-fg-muted">
            <Link to={kind === "privacy" ? "/terms" : "/privacy"} className="text-accent underline-offset-4 hover:underline">
              {kind === "privacy" ? l.terms : l.privacy}
            </Link>
          </p>
        </div>
      </article>
    </div>
  );
}

export function PrivacyPage() {
  return <LegalPage kind="privacy" />;
}

export function TermsPage() {
  return <LegalPage kind="terms" />;
}
