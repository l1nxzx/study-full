import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useEffect, useState } from "react";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { BarChart } from "@/components/stats/Charts";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiStatus } from "@/hooks/useAiStatus";
import { useAiUsage } from "@/hooks/useAiUsage";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import type { AiUsage } from "@/types";

/** "7 h 12 min", "4 min", "less than a minute". */
function untilLabel(iso: string, now: number) {
  const minutes = Math.ceil((Date.parse(iso) - now) / 60_000);
  if (minutes <= 1) return "less than a minute";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h${m > 0 ? ` ${m} min` : ""}` : `${m} min`;
}

const credits = (n: number) => `${n} ${n === 1 ? "credit" : "credits"}`;

/**
 * One limit as a labelled bar, like a fuel gauge: how much of it is used, and when it frees up.
 * The bar turns to the warning tone near the limit and to the error tone at it.
 */
function LimitMeter({ label, used, limit, detail }: { label: string; used: number; limit: number; detail: React.ReactNode }) {
  const share = limit > 0 ? Math.min(1, used / limit) : 0;
  const pct = Math.round(share * 100);
  const tone = share >= 1 ? "bad" : share >= 0.8 ? "warn" : "ok";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium text-fg">{label}</p>
        <p className={cn("shrink-0 text-[0.8125rem] tabular", tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-fg-muted")}>
          {pct}% used
        </p>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-rule"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        aria-valuetext={`${used} of ${limit} credits used`}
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
  const days = data.history;
  const total = days.reduce((sum, d) => sum + d.units, 0);
  const busiest = days.reduce<AiUsage["history"][number] | null>((best, d) => (d.units > 0 && (!best || d.units > best.units) ? d : best), null);
  const active = days.filter((d) => d.units > 0).length;
  const bars = days.map((d, i) => {
    const date = parseISO(d.day);
    const today = i === days.length - 1;
    return {
      key: d.day,
      label: format(date, "d"),
      title: `${today ? "Today" : format(date, "EEEE d MMMM")} · ${d.requests} ${d.requests === 1 ? "request" : "requests"}`,
      value: d.units,
      valueLabel: credits(d.units),
      highlight: today,
    };
  });
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium text-fg">Last 14 days</p>
        <p className="shrink-0 text-[0.8125rem] text-fg-muted tabular">{credits(total)}</p>
      </div>
      <BarChart data={bars} height={88} emptyLabel="No AI used in the last two weeks." className="mt-1" />
      {busiest && (
        <p className="mt-1.5 text-meta text-fg-faint">
          {active === 1 ? "Used on 1 day" : `Used on ${active} days`}, about {Math.round(total / active)} a day · busiest{" "}
          {busiest.day === days[days.length - 1]!.day ? "today" : format(parseISO(busiest.day), "EEE d MMM")} ({busiest.units})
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
      <SettingsSection title="AI allowance" description="The assistant and tests use AI, which has a daily allowance per account.">
        <p className="text-sm text-fg-muted">AI is turned off on this server, so nothing is used.</p>
      </SettingsSection>
    );
  }

  const costs = data
    ? [
        { label: "Writing a test", value: `${data.costs.test.min}–${data.costs.test.max} credits`, note: "by the number of questions, the difficulty and the notes it reads" },
        { label: "Grading a test", value: `${data.costs.grading.min}–${data.costs.grading.max} credits`, note: "1 per six written answers; multiple choice is free" },
        { label: "Rewriting a note", value: credits(data.costs.rewrite) },
        { label: "Anything else", value: credits(data.costs.other), note: "asking, chat, summaries, explanations, quizzes, flashcards" },
      ]
    : [];

  return (
    <SettingsSection
      title="AI allowance"
      description={`The assistant and tests use AI credits from a daily allowance. Bigger tests use more.${
        user?.role === "superadmin" ? " As the superadmin you have a much larger allowance." : ""
      }`}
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
            label="Today"
            used={data.usedToday}
            limit={data.perDay}
            detail={
              <>
                <span className="tabular">
                  {data.usedToday} of {data.perDay} credits
                </span>
                <span aria-hidden className="mx-1.5">
                  ·
                </span>
                {data.remainingToday === 0 ? "AI works again in " : "Resets in "}
                <span className="tabular">{untilLabel(data.resetsAt, now)}</span>
              </>
            }
          />

          <LimitMeter
            label={`Last ${data.burstWindowMinutes} minutes`}
            used={data.usedRecently}
            limit={data.burst}
            detail={
              <>
                <span className="tabular">
                  Up to {data.burst} credits in any {data.burstWindowMinutes} minutes
                </span>
                <span aria-hidden className="mx-1.5">
                  ·
                </span>
                {data.burstFreesAt && data.usedRecently > 0 ? (
                  <>
                    First credits free up in <span className="tabular">{untilLabel(data.burstFreesAt, now)}</span>
                  </>
                ) : (
                  "Nothing used recently"
                )}
              </>
            }
          />

          <History data={data} />

          <div>
            <p className="text-sm font-medium text-fg">What things use</p>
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
