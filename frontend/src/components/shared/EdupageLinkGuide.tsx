import { Info } from "lucide-react";
import { useState } from "react";
import { useT } from "@/i18n";

// How to get your EduPage calendar link: numbered steps, each with a screenshot when one is in
// public/guide (step-1.png ... step-4.png; see the README there). Used when signing up or joining a
// class (pages/TimetableSetupPage.tsx) and in Settings.

function StepPicture({ n, alt }: { n: number; alt: string }) {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return <img src={`/guide/step-${n}.png`} alt={alt} loading="lazy" onError={() => setMissing(true)} className="mt-2.5 w-full max-w-sm rounded-md border border-rule" />;
}

export function EdupageLinkGuide() {
  const t = useT().account.timetableGuide;
  const steps = [t.step1, t.step2, t.step3, t.step4];
  return (
    <div>
      <div className="flex gap-2.5 rounded-md border border-accent/30 bg-accent/[0.06] px-3.5 py-3 text-[0.8125rem] leading-relaxed text-fg">
        <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <p>
          <span className="font-medium">{t.notInApp}</span> {t.notInAppDetail}
        </p>
      </div>
      <ol className="mt-5 space-y-5">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-tint text-meta font-semibold text-fg">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-sm font-medium text-fg">{s.title}</p>
              <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-fg-muted">{s.text}</p>
              <StepPicture n={i + 1} alt={s.title} />
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-meta leading-relaxed text-fg-faint">{t.private}</p>
    </div>
  );
}
