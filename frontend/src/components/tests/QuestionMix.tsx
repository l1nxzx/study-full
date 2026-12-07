import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { MAX_QUESTIONS, MIN_QUESTIONS } from "@/lib/testPlan";
import { cn } from "@/lib/utils";

/**
 * A number with a minus and a plus button either side. The number can also be typed; it is
 * kept within [min, max] when you leave the field or press Enter.
 */
function Stepper({
  value,
  onChange,
  min,
  max,
  label,
  muted,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  label: string;
  /** Shown fainter, e.g. while the number is still the automatic one. */
  muted?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number.parseInt(draft, 10);
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    setDraft(null);
  };
  const button =
    "flex size-10 items-center justify-center text-fg-muted transition-colors hover:bg-tint hover:text-fg disabled:pointer-events-none disabled:opacity-35 sm:size-9";
  return (
    <div className="inline-flex h-10 items-stretch overflow-hidden rounded-md border border-rule-strong sm:h-9" role="group" aria-label={label}>
      <button type="button" className={button} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer: ${label}`}>
        <Minus className="size-4" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, "").slice(0, 2))}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(max, value + 1));
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(min, value - 1));
          }
        }}
        className={cn(
          "w-11 border-x border-rule bg-canvas text-center text-sm font-medium tabular focus-visible:bg-tint focus-visible:outline-none",
          muted ? "text-fg-muted" : "text-fg"
        )}
      />
      <button type="button" className={button} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More: ${label}`}>
        <Plus className="size-4" />
      </button>
    </div>
  );
}

type Preset = "written" | "half" | "choice" | "custom";

/**
 * How many questions the test has and how they split into written answers and multiple
 * choice. The total is worked out from the settings until you set your own; the split is all
 * written unless you change it.
 */
export function QuestionMix({
  total,
  auto,
  overridden,
  onTotalChange,
  choice,
  onChoiceChange,
  durationMinutes,
  plannedMinutes,
}: {
  total: number;
  /** The number worked out from the settings. */
  auto: number;
  /** The total is the student's own number. */
  overridden: boolean;
  /** null goes back to the automatic number. */
  onTotalChange: (total: number | null) => void;
  choice: number;
  onChoiceChange: (choice: number) => void;
  durationMinutes: number;
  /** Minutes answering everything takes, from the plan. */
  plannedMinutes: number;
}) {
  const written = total - choice;
  const half = Math.floor(total / 2);
  const preset: Preset = choice === 0 ? "written" : choice === total ? "choice" : choice === half ? "half" : "custom";
  const overrun = plannedMinutes > durationMinutes + 0.5;
  const perQuestion = durationMinutes / total;

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Stepper label="Number of questions" value={total} min={MIN_QUESTIONS} max={MAX_QUESTIONS} onChange={(n) => onTotalChange(n)} muted={!overridden} />
          {overridden ? (
            <p className="text-[0.8125rem] text-fg-muted">
              Your number
              <span aria-hidden className="mx-1.5 text-fg-faint">
                ·
              </span>
              <button type="button" onClick={() => onTotalChange(null)} className="text-accent underline-offset-4 hover:underline">
                Use automatic ({auto})
              </button>
            </p>
          ) : (
            <p className="text-[0.8125rem] text-fg-muted">Automatic, from the length and settings</p>
          )}
        </div>
        {overrun ? (
          <p className="mt-2 text-meta text-warn">
            More than fits in {durationMinutes} min: answering all of them takes about {Math.round(plannedMinutes)} min.
          </p>
        ) : (
          <p className="mt-2 text-meta text-fg-faint">
            About {perQuestion >= 10 ? Math.round(perQuestion) : Math.round(perQuestion * 2) / 2} min per question.
          </p>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-[0.8125rem] font-medium text-fg">Kinds of question</p>
          <Segmented<Preset>
            label="Kinds of question"
            size="sm"
            value={preset}
            // "All A-D" asks for the most there can be, so it stays all if the total changes.
            onChange={(p) => onChoiceChange(p === "written" ? 0 : p === "choice" ? MAX_QUESTIONS : half)}
            options={[
              { value: "written", label: "All written" },
              { value: "half", label: "Half and half" },
              { value: "choice", label: "All A–D" },
            ]}
          />
        </div>

        {/* The split at a glance: written answers in the accent, multiple choice in a quieter tone. */}
        <div className="mt-3 flex h-1.5 w-full gap-[2px] overflow-hidden rounded-full" aria-hidden>
          {written > 0 && <div className="h-full rounded-full bg-accent transition-[flex-grow] duration-200" style={{ flexGrow: written }} />}
          {choice > 0 && <div className="h-full rounded-full bg-fg-faint/45 transition-[flex-grow] duration-200" style={{ flexGrow: choice }} />}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <p className="mb-1.5 flex items-center gap-2 text-[0.8125rem] text-fg-muted">
              <span aria-hidden className="size-2 rounded-full bg-accent" />
              Written answers
            </p>
            <Stepper label="Written answers" value={written} min={0} max={total} onChange={(n) => onChoiceChange(total - n)} />
          </div>
          <div>
            <p className="mb-1.5 flex items-center gap-2 text-[0.8125rem] text-fg-muted">
              <span aria-hidden className="size-2 rounded-full bg-fg-faint/45" />
              Multiple choice (A–D)
            </p>
            <Stepper label="Multiple-choice questions" value={choice} min={0} max={total} onChange={onChoiceChange} />
          </div>
        </div>
        <p className="mt-3 text-meta text-fg-faint">
          {choice === 0
            ? "Every answer in your own words."
            : choice === total
              ? "Four options each, one correct. Marked instantly, so grading uses no AI credits."
              : "Multiple choice comes first, then the written part. Multiple choice is marked instantly, without AI credits."}
        </p>
      </div>
    </div>
  );
}
