import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import * as statsApi from "@/api/stats";
import { Section } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateShort, formatDateWithWeekday, formatMonthDay, todayISO } from "@/lib/date";
import { tr, useT } from "@/i18n";
import { BarChart, Figure } from "./Charts";
import { formatShort, formatStudyTime } from "./format";
import { FRESHNESS } from "@/lib/freshness";
import { noteWithStudy, subjectWithStudy, useStudyOverlay } from "@/lib/statsOverlay";

function last30(days: statsApi.DaySeconds[]) {
  const today = todayISO();
  return days.map((d) => ({
    key: d.date,
    label: "",
    title: formatDateWithWeekday(d.date),
    value: d.seconds,
    valueLabel: formatStudyTime(d.seconds),
    highlight: d.date === today,
  }));
}

function pct(n: number | null) {
  return n === null ? "–" : tr().account.stats.percent(Math.round(n));
}

/** "Your study of this note": time, sessions, quiz accuracy, tests and questions asked. */
export function NoteStatsSection({ noteId }: { noteId: string }) {
  const { data: fetched, isLoading } = useQuery({ queryKey: ["stats", "note", noteId], queryFn: () => statsApi.getNoteStats(noteId), staleTime: FRESHNESS.stats, refetchInterval: FRESHNESS.stats });
  const overlay = useStudyOverlay(fetched?.asOf);
  const data = fetched && overlay ? noteWithStudy(fetched, noteId, overlay) : fetched;
  const s = useT().account.stats;

  return (
    <Section title={s.noteSection}>
      {isLoading || !data ? (
        <div className="grid grid-cols-2 gap-6 py-5 sm:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-9 w-24" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 py-5 sm:grid-cols-4">
            <Figure
              label={s.timeSpent}
              value={formatStudyTime(data.time.totalSeconds)}
              detail={data.time.lastStudied ? s.lastStudied(formatDateShort(data.time.lastStudied)) : undefined}
            />
            <Figure label={s.sessions} value={data.sessions} />
            <Figure
              label={s.quizzesRight}
              value={pct(data.quizzes.accuracy)}
              detail={data.quizzes.completed ? s.quizDetail(data.quizzes.correct, data.quizzes.answered, data.quizzes.completed) : s.noQuizzes}
            />
            <Figure
              label={s.tests}
              value={data.tests.graded ? pct(data.tests.averagePercent) : "–"}
              detail={data.tests.count ? s.testsGradedOf(data.tests.graded, data.tests.count) : s.noneYet}
            />
          </div>
          {data.time.totalSeconds > 0 && <BarChart data={last30(data.time.days)} height={56} emptyLabel="" />}
          <p className="mt-3 text-meta text-fg-faint">
            {s.questionsAsked(data.assistant.questionsAsked)}
            {data.time.firstStudied ? s.firstStudied(formatMonthDay(data.time.firstStudied)) : ""}
          </p>
          {data.quizzes.missed.length > 0 && (
            <div className="mt-6">
              <p className="group-label border-b border-rule pb-2">{s.missedQuestions}</p>
              <ul className="divide-y divide-rule">
                {data.quizzes.missed.slice(0, 5).map((m, i) => (
                  <li key={`${m.attemptId}-${i}`} className="py-2.5 font-serif text-[0.9375rem] text-fg-muted">
                    {m.question.replace(/\$/g, "")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.tests.recent.length > 0 && (
            <div className="mt-6">
              <p className="group-label border-b border-rule pb-2">{s.testsWithNote}</p>
              <ul className="divide-y divide-rule">
                {data.tests.recent.slice(0, 5).map((t) => (
                  <li key={t.attemptId}>
                    <Link to={`/tests/attempts/${t.attemptId}`} className="group flex justify-between gap-3 py-2.5 text-sm">
                      <span className="truncate text-fg group-hover:text-accent">{t.title}</span>
                      <span className="shrink-0 text-fg-muted tabular">{s.percent(Math.round(t.percent))}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

/** Subject statistics for the subject page's side column. */
export function SubjectStatsSection({ subjectId }: { subjectId: string }) {
  const { data: fetched, isLoading } = useQuery({
    queryKey: ["stats", "subject", subjectId],
    queryFn: () => statsApi.getSubjectStats(subjectId),
    staleTime: FRESHNESS.stats,
    // Checked with the server while the page is open (every few minutes), so the device\'s own count is corrected.
    refetchInterval: FRESHNESS.stats,
  });
  const overlay = useStudyOverlay(fetched?.asOf);
  const data = fetched && overlay ? subjectWithStudy(fetched, subjectId, overlay) : fetched;
  const s = useT().account.stats;

  return (
    <section>
      <h2 className="group-label border-b border-rule pb-2">{s.yourStudy}</h2>
      {isLoading || !data ? (
        <div className="space-y-3 py-4">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-4 py-4">
            <Figure label={s.timeSpent} value={formatShort(data.time.totalSeconds)} detail={s.thisWeek(formatShort(data.time.last7Seconds))} />
            <Figure label={s.sessions} value={data.sessions} />
            <Figure label={s.quizzesRight} value={pct(data.quizzes.accuracy)} detail={s.quizzesCount(data.quizzes.completed)} />
            <Figure label={s.testAverage} value={pct(data.tests.averagePercent)} detail={s.gradedCount(data.tests.graded)} />
          </div>
          {data.time.totalSeconds > 0 && <BarChart data={last30(data.time.days)} height={48} emptyLabel="" />}
          {data.time.topNotes.length > 0 && (
            <>
              <p className="mt-4 text-meta text-fg-faint">{s.mostTimeOn}</p>
              <ul className="mt-1 space-y-1">
                {data.time.topNotes.slice(0, 4).map((n) => (
                  <li key={n.noteId} className="flex justify-between gap-3 text-[0.8125rem]">
                    <Link to={`/notes/${n.noteId}`} className="truncate text-fg hover:text-accent">
                      {n.title}
                    </Link>
                    <span className="shrink-0 text-fg-faint tabular">{formatShort(n.seconds)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.tests.toReview.length > 0 && (
            <p className="mt-4 text-meta leading-relaxed text-fg-faint">
              {s.toReview}<span className="text-fg-muted">{data.tests.toReview.map((t) => t.topic).join(", ")}</span>
            </p>
          )}
        </>
      )}
    </section>
  );
}
