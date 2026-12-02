import { Check, LoaderCircle, TriangleAlert } from "lucide-react";
import type { AutosaveStatus } from "@/hooks/useAutosave";
import { cn } from "@/lib/utils";

// What live saving is doing, in a few quiet words beside an editor's title.
export function SaveStatus({
  status,
  blockedHint,
  onRetry,
  className,
}: {
  status: AutosaveStatus;
  /** Why saving is on hold, when it is (a required field is empty). */
  blockedHint?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <p role="status" aria-live="polite" className={cn("flex items-center gap-1.5 text-[0.8125rem]", status === "error" || status === "blocked" ? "text-bad" : "text-fg-faint", className)}>
      {status === "saved" && (
        <>
          <Check className="size-3.5" /> Saved
        </>
      )}
      {(status === "pending" || status === "saving") && (
        <>
          <LoaderCircle className="size-3.5 animate-spin" /> Saving...
        </>
      )}
      {status === "error" && (
        <>
          <TriangleAlert className="size-3.5" /> Not saved yet. Trying again.
          {onRetry && (
            <button type="button" onClick={onRetry} className="underline underline-offset-4 hover:text-fg">
              Retry now
            </button>
          )}
        </>
      )}
      {status === "blocked" && (
        <>
          <TriangleAlert className="size-3.5" /> {blockedHint ?? "Can't save yet."}
        </>
      )}
    </p>
  );
}
