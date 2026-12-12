import { RefreshCw } from "lucide-react";
import { getErrorMessage } from "@/api/client";
import { useOpenTimetablePrompt } from "@/hooks/useTimetablePrompt";
import { useMinutesUntilRead, useRebuildRegularWeek, useScheduleIntegrationStatus } from "@/hooks/useScheduleIntegration";
import { useToast } from "@/hooks/useToast";
import { useMemo, useState } from "react";
import { ClassFormDialog } from "@/components/schedule/ClassFormDialog";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { useClasses } from "@/hooks/useClasses";
import { useSubjects } from "@/hooks/useSubjects";
import { useT } from "@/i18n";
import { weekdayLabel } from "@/lib/nav";
import type { ClassEntity } from "@/types";

// Monday first, as the timetable is read.
const dayOrder = (weekday: number) => (weekday + 6) % 7;

/**
 * The regular weekly timetable, made from your EduPage timetable (backend utils/regularWeek.ts):
 * when the link is connected, and again with Read again. Classes can be edited, not added by hand.
 */
export function RegularClassesCard() {
  const { data: classes } = useClasses();
  const { data: subjects } = useSubjects();
  const all = useT();
  const t = all.account.regularClasses;
  const [dialog, setDialog] = useState<{
    open: boolean;
    editing: ClassEntity | null;
  }>({ open: false, editing: null });
  const { data: status } = useScheduleIntegrationStatus();
  const rebuild = useRebuildRegularWeek();
  const wait = useMinutesUntilRead();
  const { toast } = useToast();
  const openPrompt = useOpenTimetablePrompt();
  // Folded by default: the list is long, and the buttons below are what is needed most of the time.
  const [expanded, setExpanded] = useState(false);

  const subjectById = useMemo(
    () => new Map((subjects ?? []).map((s) => [s.id, s])),
    [subjects],
  );
  const sorted = useMemo(
    () =>
      [...(classes ?? [])].sort(
        (a, b) =>
          dayOrder(a.weekday) - dayOrder(b.weekday) ||
          a.startTime.localeCompare(b.startTime),
      ),
    [classes],
  );
  const fixedSubjects = useMemo(() => {
    const names = new Set<string>();
    for (const c of classes ?? []) {
      const name = subjectById.get(c.subjectId)?.name;
      if (name) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [classes, subjectById]);

  return (
    <SettingsSection
      title={t.title}
      description={t.description}
    >
      <div className="space-y-4">
        {sorted.length === 0 ? (
          <p className="text-sm text-fg-faint">{t.none}</p>
        ) : !expanded ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="text-sm text-fg-muted transition-colors hover:text-fg"
          >
            {t.show(sorted.length)}
          </button>
        ) : (
          <>
            <ul className="divide-y divide-rule rounded-md border border-rule">
              {sorted.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setDialog({ open: true, editing: c })}
                    className="flex w-full items-baseline gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-tint"
                  >
                    <span className="w-10 shrink-0 text-fg-muted">
                      {weekdayLabel(c.weekday)}
                    </span>
                    <span className="tabular shrink-0 text-fg-muted">
                      {c.startTime}–{c.endTime}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {subjectById.get(c.subjectId)?.name ?? t.subjectFallback}
                    </span>
                    {c.room && (
                      <span className="shrink-0 text-meta text-fg-faint">
                        {c.room}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="text-sm text-fg-muted transition-colors hover:text-fg"
            >
              {t.hide}
            </button>
          </>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Only from the timetable: made when it's connected, made again here when it changes. */}
          {status?.connected ? (
            <Button variant="outline" onClick={() => rebuild.mutate(undefined, { onSuccess: () => toast({ title: t.readAgainDone }), onError: (err) => toast({ title: t.readAgainFailed, description: getErrorMessage(err), variant: "destructive" }) })} disabled={rebuild.isPending || wait > 0} title={wait > 0 ? all.account.scheduleImport.onceIn10 : undefined}>
              <RefreshCw className={rebuild.isPending ? "animate-spin" : undefined} /> {rebuild.isPending ? t.readingAgain : wait > 0 ? all.account.scheduleImport.availableIn(wait) : t.readAgain}
            </Button>
          ) : (
            <Button variant="outline" onClick={openPrompt}>
              {t.addTimetable}
            </Button>
          )}
          {fixedSubjects.length > 0 && (
            <p className="text-meta text-fg-faint">
              {t.subjects(fixedSubjects.join(", "))}
            </p>
          )}
        </div>
      </div>
      <ClassFormDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        editingClass={dialog.editing}
      />
    </SettingsSection>
  );
}
