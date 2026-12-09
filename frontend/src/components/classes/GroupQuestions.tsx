import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import type { TimetableQuestion } from "@/types";

// The questions of a class's shared timetable ("English: Group 1 or Group 2?"), each answered with
// one tap. Used when joining, on the class page (your groups) and by the admin for anyone.
export function GroupQuestions({
  questions,
  value,
  onChange,
  disabled,
  compact,
}: {
  questions: TimetableQuestion[];
  value: Record<string, string>;
  onChange: (questionId: string, answerId: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const t = useT().account.classTimetable;
  return (
    <div className={cn(compact ? "space-y-3" : "space-y-5")}>
      {questions.map((q) => (
        <fieldset key={q.id} disabled={disabled} className={cn(q.showIf && "border-l border-rule pl-3")}>
          <legend className={cn("font-medium text-fg", compact ? "text-[0.8125rem]" : "text-sm")}>{q.label}</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={q.label}>
            {q.answers.map((a) => {
              const selected = value[q.id] === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChange(q.id, a.id)}
                  className={cn(
                    "rounded-md border px-3 text-[0.8125rem] transition-colors disabled:opacity-50",
                    compact ? "h-8" : "h-9",
                    selected ? "border-accent-fill bg-accent-fill/15 text-fg" : "border-rule-strong text-fg-muted hover:bg-tint hover:text-fg"
                  )}
                >
                  {a.label || t.notPicked}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
