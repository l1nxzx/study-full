import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useState } from "react";
import { Link } from "react-router-dom";
import * as statsApi from "@/api/stats";
import { Page, PageHeader, Section } from "@/components/layout/PageHeader";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { BarChart, Figure, FigureRow, RankBars } from "@/components/stats/Charts";
import { AREA_LABELS, formatShort, formatStudyTime } from "@/components/stats/format";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { dateLocale, getLocale, tr, useT } from "@/i18n";
import { capitalize, formatDateLong, formatDateWithWeekday, formatDayShort, todayISO } from "@/lib/date";
import { weekdayLabel, weekdayLabelFull } from "@/lib/nav";
import { FRESHNESS } from "@/lib/freshness";
import { overviewWithStudy, useStudyOverlay } from "@/lib/statsOverlay";
import {
  PERIODS,
  averages,
  changeLabel,
  dailySeries,
  dayCount,
  MONTH_AVERAGE_AFTER_DAYS,
  WEEK_AVERAGE_AFTER_DAYS,
  monthRows,
  periodRange,
  streaks,
  sumBetween,
  weekdayAverages,
  type PeriodKey,
} from "@/lib/usage";
import { cn } from "@/lib/utils";

// A month in the interface language ("December 2026" / "December 2026"); Slovak months start lower case.
function formatMonth(month: string, pattern: string): string {
  const text = format(parseISO(`${month}-01`), pattern, { locale: dateLocale() });
  return getLocale() === "sk" ? capitalize(text) : text;
}

// Monday first, as the week is read.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

function SessionRow({ session }: { session: statsApi.SessionView }) {
  const start = parseISO(session.startedAt);
  const end = parseISO(session.lastActiveAt);
  const p = useT().account.profile;
  return (
    <li className="flex gap-4 py-3">
      <div className="w-28 shrink-0 text-[0.8125rem]">
        <p className="text-fg">{formatDayShort(session.startedAt)}</p>
        <p className="text-meta text-fg-faint tabular">
          {format(start, "HH:mm", { locale: dateLocale() })}–{format(end, "HH:mm", { locale: dateLocale() })}
        </p>
      </div>
      <div className="min-w-0 flex-1 text-[0.8125rem]">
        <p className="text-fg">
          {formatStudyTime(session.seconds)}
          <span className="text-fg-muted">{p.mostly(AREA_LABELS[session.mainArea]?.toLowerCase() ?? p.studying)}</span>
        </p>
        {session.notes.length > 0 && (
          <p className="mt-0.5 truncate text-meta text-fg-faint">
            {session.notes.map((n, i) => (
              <span key={n.noteId}>
                {i > 0 && ", "}
                {n.missing ? (
                  <span>{n.title}</span>
                ) : (
                  <Link to={n.sharedToken ? `/shared/${n.sharedToken}` : `/notes/${n.noteId}`} className="hover:text-accent">
                    {n.title}
                  </Link>
                )}
              </span>
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  const { data: fetched, isLoading, isError } = useQuery({ queryKey: ["stats", "overview"], queryFn: statsApi.getOverview, staleTime: FRESHNESS.stats, refetchInterval: FRESHNESS.stats });
  // This device's study time that the server's answer doesn't include yet is added on top.
  const overlay = useStudyOverlay(fetched?.asOf);
  const data = fetched && overlay ? overviewWithStudy(fetched, overlay) : fetched;
  const today = todayISO();
  const [periodKey, setPeriodKey] = useState<PeriodKey>("thisWeek");
  const t = useT();
  const p = t.account.profile;

  const name = user?.name || user?.email?.split("@")[0] || p.you;
  const days = data?.time.allDays ?? [];
  const first = data?.time.firstDate ?? null;
  const hasStudy = !!data && data.time.totalSeconds > 0;

  // Usage over time, for the chosen period.
  const range = periodRange(periodKey, today);
  const from = range.from ?? first ?? today;
  const current = sumBetween(days, from, range.to);
  const previous = range.previous ? sumBetween(days, range.previous.from, range.previous.to) : null;
  const periodDays = dayCount(from, range.to);
  const perDay = current.seconds / periodDays;
  const usageBars =
    periodKey === "all"
      ? monthRows(days, first, today, 24).map((row) => ({
          key: row.month,
          label: row.month.slice(5) === "01" ? row.month.slice(0, 4) : row.month.slice(5),
          title: p.monthTitle(formatMonth(row.month, p.monthPattern), row.activeDays),
          value: row.seconds,
          valueLabel: formatStudyTime(row.seconds),
          highlight: row.month === today.slice(0, 7),
        }))
      : dailySeries(days, first && first > from ? first : from, range.to).map((d) => ({
          key: d.date,
          label: d.date.slice(8),
          title: `${formatDateWithWeekday(d.date)}${d.seconds ? "" : p.noStudy}`,
          value: d.seconds,
          valueLabel: formatStudyTime(d.seconds),
          highlight: d.date === today,
        }));

  // Averages over the whole history.
  const avg = averages(days, first, today);
  const monthlyAverages = monthRows(days, first, today, 12);
  const weekdays = weekdayAverages(days, first, today);
  const span = Math.max(1, avg.spanDays);
  const streak = streaks(days, today);

  return (
    <Page width="wide">
      <PageHeader
        title={name}
        description={
          data?.time.firstDate
            ? p.since(formatDateLong(data.time.firstDate), data.time.activeDays)
            : user?.email
        }
      />

      {isLoading && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-6 @2xl:grid-cols-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-6 w-24" />
              </div>
            ))}
          </div>
          <Skeleton className="h-32 w-full" />
        </div>
      )}
      {isError && <InlineError>{p.couldNotLoad}</InlineError>}

      {data && !hasStudy && (
        <EmptyState
          title={p.emptyTitle}
          description={p.emptyDescription}
        />
      )}

      {data && hasStudy && (
        <div className="space-y-14">
          <FigureRow>
            <Figure label={p.allTime} value={formatStudyTime(data.time.totalSeconds)} detail={p.sessionCount(data.sessions.count)} />
            <Figure label={p.notes} value={data.counts.notes} detail={p.subjectCount(data.counts.subjects)} />
            <Figure label={p.streak} value={p.days(streak.current)} detail={p.longest(streak.longest)} />
            <Figure label={p.dailyAverage} value={formatStudyTime(avg.perDaySeconds)} detail={p.last30} />
          </FigureRow>

          <Section title={p.usageOverTime} description={p.usageDescription}>
            <div className="flex flex-wrap gap-1.5 pb-5 pt-5">
              {PERIODS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={periodKey === p.key}
                  onClick={() => setPeriodKey(p.key)}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[0.8125rem] transition-colors",
                    periodKey === p.key ? "border-accent bg-tint text-fg" : "border-rule text-fg-muted hover:border-rule-strong hover:text-fg"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <FigureRow>
              <Figure
                label={PERIODS.find((p) => p.key === periodKey)?.label ?? ""}
                value={formatStudyTime(current.seconds)}
                detail={
                  previous && range.previous && changeLabel(current.seconds, previous.seconds)
                    ? p.against(changeLabel(current.seconds, previous.seconds) ?? "", range.previous.label)
                    : undefined
                }
              />
              <Figure label={p.activeDays} value={p.activeOf(current.activeDays, periodDays)} />
              <Figure label={p.averagePerDay} value={formatStudyTime(perDay)} />
              <Figure
                label={p.busiestDay}
                value={current.busiest ? formatDayShort(current.busiest.date) : "–"}
                detail={current.busiest ? formatStudyTime(current.busiest.seconds) : undefined}
              />
            </FigureRow>
            <div className="pt-5">
              <BarChart
                height={96}
                data={usageBars}
                labelEvery={usageBars.length > 14 ? Math.ceil(usageBars.length / 8) : 1}
                emptyLabel={p.nothingInPeriod}
              />
            </div>
          </Section>

          <Section title={p.averages} description={p.averagesDescription}>
            <FigureRow>
              <Figure label={p.perDay} value={formatStudyTime(avg.perDaySeconds)} detail={p.last30} />
              <Figure
                label={p.perWeek}
                value={avg.perWeekSeconds === null ? "–" : formatStudyTime(avg.perWeekSeconds)}
                detail={avg.perWeekSeconds === null ? p.shownAfter(WEEK_AVERAGE_AFTER_DAYS) : p.sinceStarted}
              />
              <Figure
                label={p.perMonth}
                value={avg.perMonthSeconds === null ? "–" : formatStudyTime(avg.perMonthSeconds)}
                detail={avg.perMonthSeconds === null ? p.shownAfter(MONTH_AVERAGE_AFTER_DAYS) : p.sinceStarted}
              />
            </FigureRow>
            <div className="pt-5">
              <p className="pb-1 text-[0.8125rem] text-fg-muted">{p.weeklyByMonth}</p>
              <BarChart
                height={96}
                data={monthlyAverages.map((row) => ({
                  key: row.month,
                  label: format(parseISO(`${row.month}-01`), p.monthShortPattern, { locale: dateLocale() }),
                  title: p.monthAverageTitle(formatMonth(row.month, p.monthPattern), formatStudyTime(row.seconds), row.activeDays),
                  value: row.perWeekSeconds ?? 0,
                  valueLabel: row.perWeekSeconds === null ? p.tooEarly : formatStudyTime(row.perWeekSeconds),
                  highlight: row.month === today.slice(0, 7),
                }))}
                emptyLabel={p.notEnoughHistory}
              />
            </div>
          </Section>

          <div className="grid grid-cols-1 gap-x-14 gap-y-12 @4xl:grid-cols-2">
            <Section title={p.timeOfDay} description={p.timeOfDayDescription}>
              <BarChart
                className="pt-3"
                height={88}
                data={data.time.byHour.map((seconds, hour) => ({
                  key: String(hour),
                  label: String(hour),
                  title: p.hourAverage(`${String(hour).padStart(2, "0")}:00–${String(hour).padStart(2, "0")}:59`, formatStudyTime(seconds / span)),
                  value: seconds / span,
                  valueLabel: formatStudyTime(seconds / span),
                }))}
                labelEvery={3}
              />
            </Section>
            <Section title={p.dayOfWeek} description={p.dayOfWeekDescription}>
              <BarChart
                className="pt-3"
                height={88}
                data={WEEK_ORDER.map((d) => ({
                  key: String(d),
                  label: weekdayLabel(d),
                  title: p.weekdayAverage(weekdayLabel(d), weekdayLabelFull(d), formatStudyTime(weekdays[d]!)),
                  value: weekdays[d]!,
                  valueLabel: formatStudyTime(weekdays[d]!),
                }))}
              />
            </Section>
          </div>

          <div className="grid grid-cols-1 gap-x-14 gap-y-12 @4xl:grid-cols-2">
            <Section title={p.totalsByHour} description={p.totalsByHourDescription}>
              <BarChart
                className="pt-3"
                height={88}
                data={data.time.byHour.map((seconds, hour) => ({
                  key: String(hour),
                  label: String(hour),
                  title: p.hourTotal(`${String(hour).padStart(2, "0")}:00–${String(hour).padStart(2, "0")}:59`, formatStudyTime(seconds)),
                  value: seconds,
                  valueLabel: formatStudyTime(seconds),
                }))}
                labelEvery={3}
              />
            </Section>
            <Section title={p.totalsByWeekday} description={p.totalsByWeekdayDescription}>
              <BarChart
                className="pt-3"
                height={88}
                data={WEEK_ORDER.map((d) => ({
                  key: String(d),
                  label: weekdayLabel(d),
                  title: p.weekdayTotal(weekdayLabel(d), weekdayLabelFull(d), formatStudyTime(data.time.byWeekday[d]!)),
                  value: data.time.byWeekday[d]!,
                  valueLabel: formatStudyTime(data.time.byWeekday[d]!),
                }))}
              />
            </Section>
          </div>

          <div className="grid grid-cols-1 gap-x-14 gap-y-12 @4xl:grid-cols-2">
            <Section title={p.bySubject}>
              <RankBars
                data={data.time.bySubject.map((s) => ({
                  key: s.subjectId,
                  label: (
                    <Link to={`/subjects/${s.subjectId}`} className="hover:text-accent">
                      {s.name}
                    </Link>
                  ),
                  value: s.seconds,
                  valueLabel: formatStudyTime(s.seconds),
                  color: s.color,
                }))}
              />
            </Section>
            <Section title={p.byActivity}>
              <RankBars
                data={Object.entries(data.time.byArea)
                  .filter(([, v]) => (v ?? 0) > 0)
                  .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                  .map(([area, seconds]) => ({
                    key: area,
                    label: AREA_LABELS[area] ?? area,
                    value: seconds ?? 0,
                    valueLabel: formatStudyTime(seconds ?? 0),
                  }))}
              />
            </Section>
          </div>

          <div className="grid grid-cols-1 gap-x-14 gap-y-12 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Section
              title={p.recentSessions}
              description={
                data.sessions.count > 0
                  ? p.sessionsSummary(formatStudyTime(data.sessions.averageSeconds), formatStudyTime(data.sessions.longestSeconds))
                  : undefined
              }
            >
              {data.sessions.recent.length === 0 ? (
                <p className="py-3 text-sm text-fg-faint">{p.noSessions}</p>
              ) : (
                <ul className="divide-y divide-rule">
                  {data.sessions.recent.map((s) => (
                    <SessionRow key={s.id} session={s} />
                  ))}
                </ul>
              )}
            </Section>
            <Section title={p.mostStudied}>
              {data.time.topNotes.length === 0 ? (
                <p className="py-3 text-sm text-fg-faint">{p.noNotesStudied}</p>
              ) : (
                <ol className="divide-y divide-rule">
                  {data.time.topNotes.map((n) => (
                    <li key={n.noteId}>
                      <Link to={n.sharedToken ? `/shared/${n.sharedToken}` : `/notes/${n.noteId}`} className="group flex items-baseline justify-between gap-3 py-2.5">
                        <span className="truncate font-serif text-[0.9375rem] text-fg group-hover:text-accent">{n.title}</span>
                        <span className="shrink-0 text-meta text-fg-muted tabular">{formatShort(n.seconds)}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </Section>
          </div>

          <Section title={p.assistant}>
            <p className="py-4 text-sm text-fg-muted">
              <span className="text-fg tabular">{data.assistant.questionsAsked}</span>
              {p.questionsAskedIn(data.assistant.questionsAsked)}
              <span className="text-fg tabular">{data.assistant.conversations}</span>
              {p.savedConversations(data.assistant.conversations)}
            </p>
          </Section>
        </div>
      )}
    </Page>
  );
}
