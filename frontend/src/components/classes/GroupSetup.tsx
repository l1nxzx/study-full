import { useEffect, useState } from "react";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { useClassQuestionsAction } from "@/hooks/useClassGroups";
import { useT } from "@/i18n";
import { treeOrder, visibleQuestions } from "@/lib/classQuestions";
import { cn } from "@/lib/utils";
import type { ClassGroups } from "@/types";

// The setup a class asks for after joining (or later, when there are new questions), one step at a
// time: the welcome text, if the class has one, then each question on its own screen with Continue
// and Back. Follow-up questions appear only after the answer they depend on ("German group" only
// after German). The answers are saved after the last one. Skip, when the class allows it, ends the
// setup without saving. The step and the answers so far are kept for the session, so the page being
// built again (switching the language does that) doesn't start over.

interface Saved {
  step: number;
  answers: Record<string, string>;
}

function storageKey(classId: string) {
  return `study.groupSetup.${classId}`;
}

function readSaved(classId: string): Saved | null {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey(classId)) ?? "null") as Saved | null;
  } catch {
    return null;
  }
}

export function GroupSetup({ classId, groups, onDone }: { classId: string; groups: ClassGroups; onDone: () => void }) {
  const t = useT().account.classGroups;
  const [saved] = useState(() => readSaved(classId));
  const [answers, setAnswers] = useState<Record<string, string>>(saved?.answers ?? groups.myAnswers);
  const [step, setStep] = useState(saved?.step ?? 0);
  const save = useClassQuestionsAction(classId, (a: Record<string, string>) => api.setMyAnswers(classId, a));

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey(classId), JSON.stringify({ step, answers }));
    } catch {
      // storage unavailable: the setup still works, it just starts over if the page is rebuilt
    }
  }, [classId, step, answers]);

  function finish() {
    try {
      sessionStorage.removeItem(storageKey(classId));
    } catch {
      // nothing to clear
    }
    onDone();
  }

  // The steps: the welcome text (if any), then the questions asked given the answers so far.
  const questions = visibleQuestions(treeOrder(groups.questions), answers);
  const hasWelcome = Boolean(groups.welcome);
  const total = questions.length + (hasWelcome ? 1 : 0);
  const current = Math.min(step, total - 1);
  const question = hasWelcome ? (current === 0 ? null : questions[current - 1]) : questions[current];
  const isLast = current === total - 1;
  const picked = question ? answers[question.id] : null;

  function next() {
    if (!isLast) {
      setStep(current + 1);
      return;
    }
    // Only the answers to questions still asked are kept (a follow-up of an answer changed back is dropped).
    const kept = Object.fromEntries(visibleQuestions(treeOrder(groups.questions), answers).map((q) => [q.id, answers[q.id]]).filter(([, a]) => a));
    save.mutate(kept, { onSuccess: finish });
  }

  return (
    <div className="space-y-6">
      <p className="text-meta tabular text-fg-faint">{t.stepOf(current + 1, total)}</p>

      {question ? (
        <div>
          <h2 className="text-lg font-semibold text-fg">{question.label}</h2>
          <p className="mt-1 text-[0.8125rem] text-fg-muted">{t.pickOne}</p>
          <div className="mt-4 space-y-2" role="radiogroup" aria-label={question.label}>
            {question.answers.map((a) => {
              const selected = picked === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: a.id }))}
                  className={cn(
                    "flex h-12 w-full items-center gap-3 rounded-md border px-4 text-left text-sm transition-colors",
                    selected ? "border-accent-fill bg-accent-fill/15 text-fg" : "border-rule-strong text-fg-muted hover:bg-tint hover:text-fg"
                  )}
                >
                  <span aria-hidden className={cn("size-4 shrink-0 rounded-full border", selected ? "border-[5px] border-accent-fill" : "border-rule-strong")} />
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-line text-[0.9375rem] leading-relaxed text-fg">{groups.welcome}</p>
      )}

      <div className="space-y-2">
        <div className="flex gap-2">
          {current > 0 && (
            <Button variant="outline" size="lg" onClick={() => setStep(current - 1)} disabled={save.isPending}>
              {t.back}
            </Button>
          )}
          <Button className="flex-1" size="lg" disabled={(question !== null && !picked) || save.isPending} onClick={next}>
            {save.isPending ? t.saving : t.continue}
          </Button>
        </div>
        {groups.allowSkip && (
          <Button variant="ghost" className="w-full" onClick={finish} disabled={save.isPending}>
            {t.skip}
          </Button>
        )}
        <InlineError>{save.error ? getErrorMessage(save.error, t.couldNotSave) : null}</InlineError>
      </div>
    </div>
  );
}
