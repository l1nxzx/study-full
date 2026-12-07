import { useAiUsage } from "@/hooks/useAiUsage";
import { cn } from "@/lib/utils";

/**
 * What is left of today's AI allowance, in credits. Each AI request uses some: a test 2 to 15 by
 * its size, grading 1 to 6 by its written answers, a rewrite 2, anything else 1. It resets at midnight.
 */
export function AiAllowance({
  className,
  cost,
  costHint,
}: {
  className?: string;
  /** Units the action next to it uses. */
  cost?: number;
  /** Why the action costs what it does, added to the tooltip. */
  costHint?: string;
}) {
  const { data } = useAiUsage();
  if (!data?.costs) return null; // not loaded, or an older server without this answer
  const low = data.remainingToday <= Math.max(5, data.perDay * 0.1);
  const empty = data.remainingToday === 0 || (cost !== undefined && data.remainingToday < cost);
  const { test, grading, rewrite, other } = data.costs;
  const title =
    `AI credits today: ${data.usedToday} of ${data.perDay} used. A test uses ${test.min} to ${test.max}, grading ${grading.min} to ` +
    `${grading.max} (multiple choice is free), a rewrite ${rewrite}, anything else ${other}. It resets at midnight.` +
    (costHint ? ` ${costHint}` : "");
  return (
    <span title={title} className={cn("tabular text-meta", empty ? "text-bad" : low ? "text-warn" : "text-fg-faint", className)}>
      {empty && cost !== undefined && data.remainingToday > 0
        ? `${data.remainingToday} AI credits left today; this needs ${cost}`
        : `${data.remainingToday} of ${data.perDay} AI credits left today`}
      {cost !== undefined && !empty && (cost === 0 ? " · this uses none" : ` · this uses ${cost}`)}
    </span>
  );
}
