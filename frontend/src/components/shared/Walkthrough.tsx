import { ArrowRight, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

// A guide in steps: one picture, a title and a few lines per step, with dots for where you are,
// Back and Next. The last step can ask to tick a box before Done (e.g. that AI notes must be
// checked). Used for making notes with an AI and for the conversion prompt.

export interface WalkthroughStep {
  /** The picture: one or more icons in a row, joined by arrows (a little flow). */
  icons: LucideIcon[];
  title: string;
  text: ReactNode;
  /** A step that warns (checking AI output). */
  tone?: "warn";
}

function Picture({ icons, tone }: { icons: LucideIcon[]; tone?: "warn" }) {
  return (
    <div className={cn("flex h-36 items-center justify-center gap-3 rounded-md", tone === "warn" ? "bg-warn/[0.08]" : "bg-accent-fill/[0.08]")} aria-hidden>
      {icons.map((Icon, i) => (
        <span key={i} className="flex items-center gap-3">
          {i > 0 && <ArrowRight className="size-4 text-fg-faint" />}
          <span className={cn("flex size-14 items-center justify-center rounded-full", tone === "warn" ? "bg-warn/15 text-warn" : "bg-accent-fill/15 text-accent")}>
            <Icon className="size-7" strokeWidth={1.5} />
          </span>
        </span>
      ))}
    </div>
  );
}

export function Walkthrough({
  open,
  onOpenChange,
  steps,
  onDone,
  confirm,
  required,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  steps: WalkthroughStep[];
  onDone: () => void;
  /** A box to tick on the last step before Done. */
  confirm?: string;
  /** It can't be closed or skipped: only Done ends it (the first time the note guide shows). */
  required?: boolean;
}) {
  const t = useT().common;
  const [index, setIndex] = useState(0);
  const [ticked, setTicked] = useState(false);
  const step = steps[index];
  const last = index === steps.length - 1;

  function change(next: boolean, finished = false) {
    if (!next && required && !finished) return;
    onOpenChange(next);
    if (!next) {
      setIndex(0);
      setTicked(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        className="sm:max-w-md"
        aria-describedby={undefined}
        hideClose={required}
        onEscapeKeyDown={(e) => required && e.preventDefault()}
        onPointerDownOutside={(e) => required && e.preventDefault()}
        onInteractOutside={(e) => required && e.preventDefault()}
      >
        {/* Each step slides in; the space stays the same so nothing jumps. */}
        <div key={index} className="step-in">
          <Picture icons={step.icons} tone={step.tone} />
        </div>
        <div key={`t${index}`} className="step-in min-h-[13.5rem] sm:min-h-[12rem]">
          <DialogTitle>{step.title}</DialogTitle>
          <DialogDescription asChild>
            <div className="mt-2 space-y-2 text-sm leading-relaxed text-fg-muted">{step.text}</div>
          </DialogDescription>
          {last && confirm && (
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-md border border-rule px-3 py-2.5">
              <Checkbox className="mt-0.5" checked={ticked} onCheckedChange={(v) => setTicked(v === true)} />
              <span className="text-[0.8125rem] text-fg">{confirm}</span>
            </label>
          )}
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex gap-1.5" aria-label={t.stepOf(index + 1, steps.length)}>
            {steps.map((_, i) => (
              <span key={i} className={cn("h-1.5 rounded-full transition-all", i === index ? "w-5 bg-accent" : "w-1.5 bg-rule-strong")} />
            ))}
          </div>
          <div className="flex gap-2">
            {index > 0 && (
              <Button variant="ghost" onClick={() => setIndex(index - 1)}>
                {t.back}
              </Button>
            )}
            {last ? (
              <Button
                disabled={Boolean(confirm) && !ticked}
                onClick={() => {
                  onDone();
                  change(false, true);
                }}
              >
                {t.done}
              </Button>
            ) : (
              <Button onClick={() => setIndex(index + 1)}>{t.next}</Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
