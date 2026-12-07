import { SettingsSection } from "@/components/settings/SettingsSection";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiStatus } from "@/hooks/useAiStatus";
import { useAiUsage } from "@/hooks/useAiUsage";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

// The account's AI allowance: what's left today, the short-term limit, and what each action uses.
// The server counts and enforces it (backend middleware/aiLimit.ts); this only shows it.
export function AiAllowanceSection() {
  const aiEnabled = useAiStatus();
  const { user } = useAuth();
  const { data, isLoading } = useAiUsage(aiEnabled !== false);

  if (aiEnabled === false) {
    return (
      <SettingsSection title="AI allowance" description="The assistant and tests use AI, which has a daily allowance per account.">
        <p className="text-sm text-fg-muted">AI is turned off on this server, so nothing is used.</p>
      </SettingsSection>
    );
  }

  const low = data ? data.remainingToday <= Math.max(5, data.perDay * 0.1) : false;
  const costs = data
    ? [
        { label: "Writing a test", units: data.costs.test },
        { label: "Grading a test", units: data.costs.grading },
        { label: "Rewriting a note", units: data.costs.rewrite },
        { label: "Anything else (asking, chat, summaries, explanations, quizzes, flashcards)", units: data.costs.other },
      ]
    : [];

  return (
    <SettingsSection
      title="AI allowance"
      description={`The assistant and tests use AI credits from a daily allowance. It resets at midnight.${user?.role === "superadmin" ? " As the superadmin you have a much larger allowance." : ""}`}
    >
      {isLoading || !data ? (
        <div className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3 w-64" />
        </div>
      ) : (
        <div className="space-y-5">
          <div>
            <p className={cn("text-sm font-medium tabular", data.remainingToday === 0 ? "text-bad" : low ? "text-warn" : "text-fg")}>
              {data.remainingToday} of {data.perDay} credits left today
            </p>
            <p className="mt-1 text-[0.8125rem] text-fg-muted">
              {data.remainingToday === 0
                ? "You've used today's allowance. AI features work again after midnight."
                : `${data.usedToday} used so far. To spread use out, at most ${data.burst} can be used in any 10 minutes${
                    data.remainingNow < data.burst ? ` (${data.remainingNow} available right now)` : ""
                  }.`}
            </p>
          </div>
          <dl className="divide-y divide-rule border-y border-rule text-[0.8125rem]">
            {costs.map((c) => (
              <div key={c.label} className="flex items-baseline justify-between gap-4 py-2">
                <dt className="text-fg-muted">{c.label}</dt>
                <dd className="shrink-0 tabular text-fg">
                  {c.units} {c.units === 1 ? "credit" : "credits"}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </SettingsSection>
  );
}
