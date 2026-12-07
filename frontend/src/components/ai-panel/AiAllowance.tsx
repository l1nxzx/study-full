import { useAiUsage } from "@/hooks/useAiUsage";
import { cn } from "@/lib/utils";

/**
 * What is left of today's AI allowance, in credits. Each AI request uses some: a test 5, grading 3, a
 * rewrite 2, anything else 1. It resets at midnight.
 */
export function AiAllowance({ className, cost }: { className?: string; /** Units the action next to it uses. */ cost?: number }) {
  const { data } = useAiUsage();
  if (!data) return null;
  const low = data.remainingToday <= Math.max(5, data.perDay * 0.1);
  const empty = data.remainingToday === 0 || (cost !== undefined && data.remainingToday < cost);
  const title = `AI credits today: ${data.usedToday} of ${data.perDay} used. A test uses ${data.costs.test}, grading ${data.costs.grading}, a rewrite ${data.costs.rewrite}, anything else ${data.costs.other}. It resets at midnight.`;
  return (
    <span title={title} className={cn("tabular text-meta", empty ? "text-bad" : low ? "text-warn" : "text-fg-faint", className)}>
      {empty && cost !== undefined && data.remainingToday > 0
        ? `${data.remainingToday} AI credits left today; this needs ${cost}`
        : `${data.remainingToday} of ${data.perDay} AI credits left today`}
      {cost !== undefined && !empty && ` · this uses ${cost}`}
    </span>
  );
}
