import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/usePreferences";
import { useT } from "@/i18n";

export const REVIEW_BANNER_TIP = "ai-review-banner";

interface AiReviewBannerProps {
  alterationCount: number;
  additionCount: number;
  onAcceptAll: () => void;
  onRejectAll: () => void;
  isSaving?: boolean;
}

// Explains the transcription markers once. Closing it hides it for good (saved to the account,
// so it stays hidden on every device); the markers keep their own inline controls.
export function AiReviewBanner({ alterationCount, additionCount, onAcceptAll, onRejectAll, isSaving }: AiReviewBannerProps) {
  const { isTipDismissed, dismissTip } = usePreferences();
  const t = useT().notes.reviewBanner;
  if (alterationCount === 0 && additionCount === 0) return null;
  if (isTipDismissed(REVIEW_BANNER_TIP)) return null;

  return (
    <div className="relative mb-8 flex flex-col gap-3 border-l-2 border-warn py-1 pl-4 pr-10 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm leading-relaxed">
        <p className="font-medium text-fg">{t.title}</p>
        <p className="text-fg-muted">
          {alterationCount > 0 && (
            <>
              {t.corrected(alterationCount)}{" "}
            </>
          )}
          {additionCount > 0 && (
            <>{t.added(additionCount)}</>
          )}
        </p>
      </div>
      {alterationCount > 0 && (
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="ghost" onClick={onRejectAll} disabled={isSaving}>
            {t.keepOriginals}
          </Button>
          <Button size="sm" variant="outline" onClick={onAcceptAll} disabled={isSaving}>
            {t.acceptAll}
          </Button>
        </div>
      )}
      <button
        type="button"
        onClick={() => dismissTip(REVIEW_BANNER_TIP)}
        title={t.dismissTitle}
        aria-label={t.dismissLabel}
        className="absolute right-0 top-0 flex size-8 items-center justify-center rounded-md text-fg-faint transition-colors hover:bg-tint hover:text-fg"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
