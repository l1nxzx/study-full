import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { ArrowRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import * as statsApi from "@/api/stats";
import * as testsApi from "@/api/tests";
import { Page, Section, SectionLink } from "@/components/layout/PageHeader";
import { DayCardRow } from "@/components/schedule/DayCardRow";
import { SubjectSwatch } from "@/components/shared/SubjectSwatch";
import { BarChart } from "@/components/stats/Charts";
import { formatStudyTime } from "@/components/stats/format";
import { TaskItem } from "@/components/tasks/TaskItem";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { dateLocale, useT } from "@/i18n";
import { useClasses } from "@/hooks/useClasses";
import { useNotes } from "@/hooks/useNotes";
import { useScheduleEvents } from "@/hooks/useScheduleEvents";
import { useSubjects } from "@/hooks/useSubjects";
import { useDeleteTask, useTasks, useUpdateTask } from "@/hooks/useTasks";
import { addDaysISO, capitalize, formatDateShort, formatDateWithWeekday, formatDayShort, formatTime, todayISO, weekdayOf } from "@/lib/date";
import { computeDefaultAnchorDate, getUpcomingOccurrences, occurrencesForDate } from "@/lib/scheduleOccurrence";
import { testTitle } from "@/lib/testLabels";
import { cn } from "@/lib/utils";
import type { Subject, Task } from "@/types";
import { FRESHNESS } from "@/lib/freshness";
import { Button } from "@/components/ui/button";
import { useScheduleIntegrationStatus } from "@/hooks/useScheduleIntegration";
import { useOpenTimetablePrompt } from "@/hooks/useTimetablePrompt";
import { overviewWithStudy, useStudyOverlay } from "@/lib/statsOverlay";

const FETCH_FROM = addDaysISO(todayISO(), -3);
const FETCH_TO = addDaysISO(todayISO(), 30);

/** A quiet one-line state ("nothing here") in a single text style. */
function Quiet({ children }: { children: ReactNode }) {
  return <p className="py-3 text-sm text-fg-muted">{children}</p>;
}

function SectionSkeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className="space-y-3 pt-4" aria-hidden>
      {[...Array(lines)].map((_, i) => (
        <Skeleton key={i} className={cn("h-4", i % 2 ? "w-1/2" : "w-2/3")} />
      ))}
    </div>
  );
}

function TaskGroup({
  label,
  tone,
  tasks,
  subjectById,
  overdue,
  hideDate,
  onToggle,
  onDelete,
}: {
  label: string;
  tone?: "bad" | "accent";
  tasks: Task[];
  subjectById: Map<string, Subject>;
  overdue?: boolean;
  hideDate?: boolean;
  onToggle: (id: string, completed: boolean) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div>
      <p className={cn("group-label pt-4", tone === "bad" && "text-bad", tone === "accent" && "text-accent")}>{label}</p>
      <div className="divide-y divide-rule">
        {tasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            subject={task.subjectId ? subjectById.get(task.subjectId) : undefined}
            overdue={overdue}
            hideDate={hideDate}
            onToggle={(completed) => onToggle(task.id, completed)}
            onDelete={() => onDelete(task.id)}
          />
        ))}
      </div>
    </div>
  );
}

/** A row that takes you back into something: an open test, a note you were studying. */
function ContinueRow({ to, title, detail }: { to: string; title: string; detail: string }) {
  return (
    <li>
      <Link to={to} className="group flex items-center gap-3 py-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif text-[0.9375rem] font-medium text-fg transition-colors group-hover:text-accent">
            {title}
          </span>
          <span className="mt-0.5 block truncate text-meta text-fg-faint">{detail}</span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-fg-faint transition-colors group-hover:text-accent" />
      </Link>
    </li>
  );
}

// Orientation first: where you are in the school day, what's due, what you were in the middle
// of, and how much you've studied lately. Each section waits for its own data and shows a
// skeleton meanwhile, so nothing flashes an empty state before the real content arrives.
export function DashboardPage() {
  const t = useT();
  const td = t.planner.dashboard;
  const { data: integration } = useScheduleIntegrationStatus();
  const openTimetablePrompt = useOpenTimetablePrompt();
  const { user } = useAuth();
  const { data: classes, isPending: classesPending } = useClasses();
  const { data: subjects } = useSubjects();
  const { data: importedEvents, isPending: eventsPending } = useScheduleEvents(FETCH_FROM, FETCH_TO);
  const { data: notes, isPending: notesPending } = useNotes();
  const { data: tasks, isPending: tasksPending } = useTasks();
  const { data: fetchedStats, isPending: statsPending } = useQuery({ queryKey: ["stats", "overview"], queryFn: statsApi.getOverview, staleTime: FRESHNESS.stats, refetchInterval: FRESHNESS.stats });
  // This device's study time that the server's answer doesn't include yet is added on top.
  const overlay = useStudyOverlay(fetchedStats?.asOf);
  const stats = fetchedStats && overlay ? overviewWithStudy(fetchedStats, overlay) : fetchedStats;
  const { data: tests } = useQuery({ queryKey: ["tests"], queryFn: testsApi.listTests, staleTime: FRESHNESS.tests });
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();

  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const subjectById = new Map((subjects || []).map((s) => [s.id, s]));
  const events = importedEvents || [];
  const classList = classes || [];
  const today = todayISO();

  // Schedule: the day to show (today, or the next school day once today's lessons are over).
  const scheduleReady = !classesPending && !eventsPending;
  const noTimetable = scheduleReady && classList.length === 0 && events.length === 0;
  const todayOccurrences = occurrencesForDate(today, weekdayOf(today), events, classList, subjectById);
  const anchorDate = computeDefaultAnchorDate(todayOccurrences, now);
  const anchorOccurrences = occurrencesForDate(anchorDate, weekdayOf(anchorDate), events, classList, subjectById);
  const nextOccurrence = getUpcomingOccurrences(classList, events, subjectById, 1, now)[0];

  // Tasks: overdue, today, tomorrow and the rest of the week; otherwise the next one further out.
  const open = (tasks || []).filter((t) => !t.completed && t.dueDate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const tomorrowISO = addDaysISO(today, 1);
  const weekEnd = addDaysISO(today, 7);
  const overdue = open.filter((t) => t.dueDate! < today);
  const dueToday = open.filter((t) => t.dueDate === today);
  const dueTomorrow = open.filter((t) => t.dueDate === tomorrowISO);
  const thisWeek = open.filter((t) => t.dueDate! > tomorrowISO && t.dueDate! <= weekEnd);
  const later = open.find((t) => t.dueDate! > weekEnd);
  const weekCount = overdue.length + dueToday.length + dueTomorrow.length + thisWeek.length;

  // Continue: an unfinished test try, a test still being written, the note you studied last.
  const openTest = tests?.find((t) => t.status === "ready" && t.openAttemptId);
  const writingTest = tests?.find((t) => t.status === "generating");
  const lastNote = stats?.sessions.recent.flatMap((s) => s.notes)[0];
  const continueRows = [
    openTest && { to: `/tests/attempts/${openTest.openAttemptId}`, title: testTitle(openTest), detail: td.continueTest },
    writingTest && { to: `/tests/${writingTest.id}`, title: testTitle(writingTest), detail: td.continueWriting },
    lastNote && { to: `/notes/${lastNote.noteId}`, title: lastNote.title, detail: td.continueNote },
  ].filter(Boolean) as { to: string; title: string; detail: string }[];

  const recentNotes = (notes || []).slice(0, 5);
  const last7 = stats?.time.days.slice(-7) ?? [];

  // One line that sums up the day, once everything it mentions has loaded.
  const summaryParts: string[] = [];
  if (scheduleReady && !noTimetable) {
    const left = todayOccurrences.length;
    summaryParts.push(left === 0 ? td.summaryNoClasses : td.summaryClasses(left));
  }
  if (!tasksPending) summaryParts.push(weekCount === 0 ? td.summaryNothingDue : td.summaryDue(weekCount));
  if (stats && stats.time.todaySeconds > 0) summaryParts.push(td.summaryStudied(formatStudyTime(stats.time.todaySeconds)));
  const summaryReady = scheduleReady && !tasksPending && !statsPending;

  const displayName = user?.name || user?.email?.split("@")[0] || "";
  const handleToggle = (id: string, completed: boolean) => updateTask.mutate({ id, input: { completed } });
  const handleDelete = (id: string) => deleteTask.mutate(id);

  return (
    <Page width="wide">
      <header className="mb-10">
        <p className="text-[0.8125rem] text-fg-muted">{formatDateWithWeekday(format(now, "yyyy-MM-dd"))}</p>
        <h1 className="page-title mt-0.5">
          {td.greeting(now.getHours())}
          {displayName ? `, ${displayName}` : ""}
        </h1>
        <div className="mt-1.5 h-5">
          {summaryReady ? (
            <p className="text-sm text-fg-muted first-letter:uppercase">{summaryParts.join(" · ")}.</p>
          ) : (
            <Skeleton className="h-3.5 w-60" />
          )}
        </div>
      </header>

      {/* Until the EduPage timetable is connected: the way to add it, quietly, at the top. */}
      {integration && !integration.connected && (
        <div className="-mt-4 mb-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-2 border-accent pl-3">
          <p className="text-[0.8125rem] text-fg-muted">{t.account.timetablePrompt.text}</p>
          <Button size="sm" variant="outline" onClick={openTimetablePrompt}>
            {t.account.timetablePrompt.title}
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-x-14 gap-y-12 @4xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-12">
          {!scheduleReady ? (
            <div className="space-y-3" aria-hidden>
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : noTimetable ? (
            <Section title={t.common.today}>
              <Quiet>
                {td.noTimetable}{" "}
                <button type="button" onClick={openTimetablePrompt} className="text-accent underline-offset-4 hover:underline">
                  {td.noTimetableLink}
                </button>
              </Quiet>
            </Section>
          ) : anchorOccurrences.length > 0 ? (
            <DayCardRow
              date={anchorDate}
              classes={classList}
              importedEvents={events}
              subjectById={subjectById}
              now={now}
              showStatus
              tasks={tasks || []}
            />
          ) : (
            <Section title={t.common.today} action={<SectionLink to="/schedule">{td.scheduleLink}</SectionLink>}>
              <Quiet>
                {td.noClassesToday}
                {nextOccurrence && (
                  <>
                    {" "}
                    {td.next} <span className="text-fg">{nextOccurrence.title}</span>
                    {td.nextClassWhen(formatDayShort(nextOccurrence.date), formatTime(nextOccurrence.startTime))}
                  </>
                )}
              </Quiet>
            </Section>
          )}

          <Section title={td.upNext} action={<SectionLink to="/tasks">{td.allTasks}</SectionLink>}>
            {tasksPending ? (
              <SectionSkeleton />
            ) : weekCount === 0 ? (
              <Quiet>
                {td.nothingDueThisWeek}
                {later ? (
                  <>
                    {" "}
                    {td.next} <span className="text-fg">{later.title}</span>
                    {td.nextTaskWhen(formatDateShort(later.dueDate!))}
                  </>
                ) : (
                  <>
                    {" "}
                    <Link to="/tasks" className="text-accent underline-offset-4 hover:underline">
                      {td.addTaskLink}
                    </Link>
                  </>
                )}
              </Quiet>
            ) : (
              <div>
                {overdue.length > 0 && (
                  <TaskGroup label={td.overdue} tone="bad" tasks={overdue} subjectById={subjectById} overdue onToggle={handleToggle} onDelete={handleDelete} />
                )}
                {dueToday.length > 0 && (
                  <TaskGroup label={td.dueToday} tasks={dueToday} subjectById={subjectById} hideDate onToggle={handleToggle} onDelete={handleDelete} />
                )}
                {dueTomorrow.length > 0 && (
                  <TaskGroup label={td.prepareForTomorrow} tone="accent" tasks={dueTomorrow} subjectById={subjectById} hideDate onToggle={handleToggle} onDelete={handleDelete} />
                )}
                {thisWeek.length > 0 && (
                  <TaskGroup label={td.laterThisWeek} tasks={thisWeek} subjectById={subjectById} onToggle={handleToggle} onDelete={handleDelete} />
                )}
              </div>
            )}
          </Section>

          {continueRows.length > 0 && (
            <Section title={td.continue}>
              <ul className="divide-y divide-rule">
                {continueRows.map((row) => (
                  <ContinueRow key={row.to} {...row} />
                ))}
              </ul>
            </Section>
          )}

          <Section title={td.yourWeek} action={<SectionLink to="/profile">{td.statistics}</SectionLink>}>
            {statsPending ? (
              <SectionSkeleton lines={3} />
            ) : !stats || stats.time.totalSeconds === 0 ? (
              <Quiet>{td.noStudyTime}</Quiet>
            ) : (
              <div className="grid grid-cols-1 gap-x-10 gap-y-6 pt-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <dl className="grid grid-cols-3 gap-4">
                  {[
                    [t.common.today, formatStudyTime(stats.time.todaySeconds)],
                    [td.last7Days, formatStudyTime(stats.time.last7Seconds)],
                    [td.tests, stats.tests.averagePercent === null ? "–" : td.testsAverage(Math.round(stats.tests.averagePercent))],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-meta text-fg-faint">{label}</dt>
                      <dd className="mt-0.5 text-base font-semibold leading-tight text-fg tabular">{value}</dd>
                    </div>
                  ))}
                </dl>
                <BarChart
                  height={56}
                  data={last7.map((d) => ({
                    key: d.date,
                    label: capitalize(format(parseISO(d.date), "EEEEE", { locale: dateLocale() })),
                    title: formatDateWithWeekday(d.date),
                    value: d.seconds,
                    valueLabel: formatStudyTime(d.seconds),
                    highlight: d.date === today,
                  }))}
                />
              </div>
            )}
          </Section>
        </div>

        <aside className="space-y-10">
          <section>
            <div className="mb-1 flex items-baseline justify-between">
              <h2 className="group-label">{td.recentNotes}</h2>
              <SectionLink to="/notes">{td.allNotes}</SectionLink>
            </div>
            {notesPending ? (
              <SectionSkeleton lines={3} />
            ) : recentNotes.length === 0 ? (
              <Quiet>
                {td.noNotes}{" "}
                <Link to="/notes/new" className="text-accent underline-offset-4 hover:underline">
                  {td.addFirstNote}
                </Link>
              </Quiet>
            ) : (
              <ul className="divide-y divide-rule">
                {recentNotes.map((note) => {
                  const subject = (note.subjectId ? subjectById.get(note.subjectId) : undefined);
                  return (
                    <li key={note.id}>
                      <Link to={`/notes/${note.id}`} className="group block py-2.5">
                        <span className="block truncate font-serif text-[0.9375rem] font-medium text-fg transition-colors group-hover:text-accent">
                          {note.title}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-meta text-fg-faint">
                          {subject && <SubjectSwatch color={subject.color} />}
                          <span className="truncate">{subject?.name}</span>
                          <span aria-hidden>·</span>
                          <span className="shrink-0 tabular">{formatDateShort(note.date)}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {stats && stats.tests.recent.length > 0 && (
            <section>
              <div className="mb-1 flex items-baseline justify-between">
                <h2 className="group-label">{td.recentTests}</h2>
                <SectionLink to="/tests">{td.allTests}</SectionLink>
              </div>
              <ul className="divide-y divide-rule">
                {stats.tests.recent.slice(0, 3).map((t) => (
                  <li key={t.attemptId}>
                    <Link to={`/tests/attempts/${t.attemptId}`} className="group flex items-baseline justify-between gap-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-fg group-hover:text-accent">{t.title}</span>
                        <span className="block text-meta text-fg-faint">{formatDistanceToNow(parseISO(t.gradedAt), { addSuffix: true, locale: dateLocale() })}</span>
                      </span>
                      <span className={cn("shrink-0 text-sm tabular", t.percent >= 85 ? "text-ok" : t.percent >= 50 ? "text-fg" : "text-bad")}>
                        {td.percent(Math.round(t.percent))}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </Page>
  );
}
