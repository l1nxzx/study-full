import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useEffect, useState } from "react";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { BarChart } from "@/components/stats/Charts";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiStatus } from "@/hooks/useAiStatus";
import { useAiUsage } from "@/hooks/useAiUsage";
import { useAuth } from "@/hooks/useAuth";
import { dateLocale, getLocale, tr, useT } from "@/i18n";
import { capitalize } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { AiUsage } from "@/types";

/** "7 h 12 min", "4 min", "less than a minute". */
function untilLabel(iso: string, now: number) {
  const minutes = Math.ceil((Date.parse(iso) - now) / 60_000);
  const t = tr().account;
  if (minutes <= 1) return t.aiAllowance.lessThanMinute;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? t.stats.hoursMinutes(h, m) : t.stats.hours(h)) : t.stats.minutes(m);
}

const credits = (n: number) => tr().account.aiAllowance.credits(n);

// A date pattern from the dictionary, with the date-fns locale; Slovak weekdays start lower case.
function formatDay(date: Date, pattern: string): string {
  const text = format(date, pattern, { locale: dateLocale() });
  return getLocale() === "sk" ? capitalize(text) : text;
}

/**
 * One limit as a labelled bar, like a fuel gauge: how much of it is used, and when it frees up.
 * The bar turns to the warning tone near the limit and to the error tone at it.
 */
function LimitMeter({ label, used, limit, detail }: { label: string; used: number; limit: number; detail: React.ReactNode }) {
  const share = limit > 0 ? Math.min(1, used / limit) : 0;
  const pct = Math.round(share * 100);
  const tone = share >= 1 ? "bad" : share >= 0.8 ? "warn" : "ok";
  const t = useT().account.aiAllowance;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium text-fg">{label}</p>
        <p className={cn("shrink-0 text-[0.8125rem] tabular", tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-fg-muted")}>
          {t.percentUsed(pct)}
        </p>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-rule"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        aria-valuetext={t.usedOfLimit(used, limit)}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500", tone === "bad" ? "bg-bad" : tone === "warn" ? "bg-warn" : "bg-accent")}
          style={{ width: `${used > 0 ? Math.max(2, pct) : 0}%` }}
        />
      </div>
      <p className="mt-1.5 text-meta text-fg-faint">{detail}</p>
    </div>
  );
}

function History({ data }: { data: AiUsage }) {
  const t = useT();
  const a = t.account.aiAllowance;
  const days = data.history;
  const total = days.reduce((sum, d) => sum + d.units, 0);
  const busiest = days.reduce<AiUsage["history"][number] | null>((best, d) => (d.units > 0 && (!best || d.units > best.units) ? d : best), null);
  const active = days.filter((d) => d.units > 0).length;
  const bars = days.map((d, i) => {
    const date = parseISO(d.day);
    const today = i === days.length - 1;
    return {
      key: d.day,
      label: format(date, "d", { locale: dateLocale() }),
      title: a.barTitle(today ? t.common.today : formatDay(date, a.barDayPattern), d.requests),
      value: d.units,
      valueLabel: credits(d.units),
      highlight: today,
    };
  });
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium text-fg">{a.last14}</p>
        <p className="shrink-0 text-[0.8125rem] text-fg-muted tabular">{credits(total)}</p>
      </div>
      <BarChart data={bars} height={88} emptyLabel={a.noAiRecently} className="mt-1" />
      {busiest && (
        <p className="mt-1.5 text-meta text-fg-faint">
          {a.usedOnDays(active, Math.round(total / active))}
          {busiest.day === days[days.length - 1]!.day ? a.busiestToday : format(parseISO(busiest.day), a.busiestPattern, { locale: dateLocale() })} ({busiest.units})
        </p>
      )}
    </div>
  );
}

// The account's AI allowance: today's use and the short-term limit as bars, the last two weeks
// as a chart, and what each action uses. The server counts and enforces it (backend
// middleware/aiLimit.ts); this only shows it.
export function AiAllowanceSection() {
  const aiEnabled = useAiStatus();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading } = useAiUsage(aiEnabled !== false);
  const t = useT().account.aiAllowance;
  // A clock for the countdowns. When the short-term window frees up, the numbers are read again.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(id);
  }, []);
  const freesAt = data?.burstFreesAt ? Date.parse(data.burstFreesAt) : null;
  const resetsAt = data ? Date.parse(data.resetsAt) : null;
  useEffect(() => {
    if ((freesAt && now >= freesAt) || (resetsAt && now >= resetsAt)) void queryClient.invalidateQueries({ queryKey: ["ai-usage"] });
  }, [now, freesAt, resetsAt, queryClient]);

  if (aiEnabled === false) {
    return (
      <SettingsSection title={t.title} description={t.offDescription}>
        <p className="text-sm text-fg-muted">{t.off}</p>
      </SettingsSection>
    );
  }

  const costs = data
    ? [
        { label: t.writingTest, value: t.creditRange(data.costs.test.min, data.costs.test.max), note: t.writingTestNote },
        { label: t.gradingTest, value: t.creditRange(data.costs.grading.min, data.costs.grading.max), note: t.gradingTestNote },
        { label: t.rewriting, value: credits(data.costs.rewrite) },
        { label: t.anythingElse, value: credits(data.costs.other), note: t.anythingElseNote },
      ]
    : [];

  return (
    <SettingsSection
      title={t.title}
      description={`${t.description}${user?.role === "superadmin" ? t.superadminNote : ""}`}
    >
      {isLoading || !data ? (
        <div className="space-y-6">
          {[0, 1].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-2 w-full" />
              <Skeleton className="h-3 w-48" />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-7">
          <LimitMeter
            label={t.today}
            used={data.usedToday}
            limit={data.perDay}
            detail={
              <>
                <span className="tabular">
                  {t.todayCredits(data.usedToday, data.perDay)}
                </span>
                <span aria-hidden className="mx-1.5">
                  ·
                </span>
                {data.remainingToday === 0 ? t.worksAgainIn : t.resetsIn}
                <span className="tabular">{untilLabel(data.resetsAt, now)}</span>
              </>
            }
          />

          <LimitMeter
            label={t.lastMinutes(data.burstWindowMinutes)}
            used={data.usedRecently}
            limit={data.burst}
            detail={
              <>
                <span className="tabular">
                  {t.upTo(data.burst, data.burstWindowMinutes)}
                </span>
                <span aria-hidden className="mx-1.5">
                  ·
                </span>
                {data.burstFreesAt && data.usedRecently > 0 ? (
                  <>
                    {t.freeUpIn}<span className="tabular">{untilLabel(data.burstFreesAt, now)}</span>
                  </>
                ) : (
                  t.nothingRecently
                )}
              </>
            }
          />

          <History data={data} />

          <div>
            <p className="text-sm font-medium text-fg">{t.whatThingsUse}</p>
            <dl className="mt-2 divide-y divide-rule border-y border-rule text-[0.8125rem]">
              {costs.map((c) => (
                <div key={c.label} className="flex items-baseline justify-between gap-4 py-2">
                  <dt className="min-w-0 text-fg-muted">
                    {c.label}
                    {c.note && <span className="block text-meta text-fg-faint">{c.note}</span>}
                  </dt>
                  <dd className="shrink-0 tabular text-fg">{c.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </SettingsSection>
  );
}
