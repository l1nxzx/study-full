import { useState } from "react";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { useTimetableAction } from "@/hooks/useClassGroups";
import { useT } from "@/i18n";
import type { ClassTimetable } from "@/types";
import { GroupQuestions } from "./GroupQuestions";

// The setup a class can ask for after joining (or later, when there are new questions): its welcome
// text and the questions about your groups. Continue saves the answers; Skip only when the class
// allows it. `onDone` runs after either.
export function GroupSetup({
  classId,
  className,
  timetable,
  onDone,
  hideHeading,
}: {
  classId: string;
  className: string;
  timetable: ClassTimetable;
  onDone: () => void;
  /** The page around it already shows the title and welcome text. */
  hideHeading?: boolean;
}) {
  const t = useT().account.classTimetable;
  const [answers, setAnswers] = useState<Record<string, string>>(timetable.myAnswers);
  const save = useTimetableAction(classId, (a: Record<string, string>) => api.setMyAnswers(classId, a));
  const complete = timetable.questions.every((q) => answers[q.id]);

  return (
    <div className="space-y-5">
      <div className={hideHeading ? "hidden" : undefined}>
        <h2 className="text-base font-semibold text-fg">{t.setupTitle}</h2>
        <p className="mt-1 whitespace-pre-line text-[0.8125rem] leading-relaxed text-fg-muted">{timetable.welcome || t.setupDescription(className)}</p>
      </div>
      <GroupQuestions questions={timetable.questions} value={answers} onChange={(q, a) => setAnswers((prev) => ({ ...prev, [q]: a }))} disabled={save.isPending} />
      <div className="space-y-2">
        <Button className="w-full" size="lg" disabled={!complete || save.isPending} onClick={() => save.mutate(answers, { onSuccess: onDone })}>
          {save.isPending ? t.saving : t.continue}
        </Button>
        {!complete && !timetable.allowSkip && <p className="text-meta text-fg-faint">{t.answerAll}</p>}
        {timetable.allowSkip && (
          <Button variant="ghost" className="w-full" onClick={onDone} disabled={save.isPending}>
            {t.skip}
          </Button>
        )}
        <InlineError>{save.error ? getErrorMessage(save.error, t.couldNotSave) : null}</InlineError>
      </div>
    </div>
  );
}
