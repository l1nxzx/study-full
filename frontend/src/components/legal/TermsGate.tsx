import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import * as authApi from "@/api/auth";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useT } from "@/i18n";
import { formatDateLong } from "@/lib/date";
import { LEGAL_VERSION } from "@/lib/legal";
import { POPUP_SHOWN_KEY } from "@/lib/popups";

// Accounts that haven't agreed to the current Terms of use (made before there were any, or the
// terms changed since: the text differs): asked once, and Study can't be used until they agree or log out.
export function TermsGate() {
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const t = useT();
  const l = t.legal;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = user?.termsAccepted === false;
  // Agreed to an older version: say what happened (changed on a date), not that the terms are new.
  const changed = user?.termsAgreedBefore === true;

  if (open) {
    // No other popup on top of this one in this visit (components/timetable/TimetablePrompt.tsx).
    try {
      sessionStorage.setItem(POPUP_SHOWN_KEY, "1");
    } catch {
      // storage unavailable
    }
  }

  async function agree() {
    setSaving(true);
    setFailed(false);
    try {
      const next = await authApi.acceptTerms();
      queryClient.setQueryData(["auth", "me"], next);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        hideClose
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{changed ? l.gateTitleChanged : l.gateTitle}</DialogTitle>
          <DialogDescription>{changed ? l.gateBodyChanged(formatDateLong(LEGAL_VERSION)) : l.gateBody}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5 text-sm">
          <Link to="/terms" className="text-accent underline-offset-4 hover:underline">
            {l.terms}
          </Link>
          <Link to="/privacy" className="text-accent underline-offset-4 hover:underline">
            {l.privacy}
          </Link>
        </div>
        {failed && <InlineError>{l.gateFailed}</InlineError>}
        <DialogFooter>
          <Button variant="ghost" onClick={logout}>
            {l.gateLogOut}
          </Button>
          <Button onClick={agree} disabled={saving}>
            {saving ? l.gateAgreeing : l.gateAgree}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
