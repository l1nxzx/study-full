import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import * as authApi from "@/api/auth";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useT } from "@/i18n";
import { POPUP_SHOWN_KEY } from "@/lib/popups";

// Accounts that haven't agreed to the current Terms of use (made before there were any, or the
// terms changed since): asked once, and Study can't be used until they agree or log out.
export function TermsGate() {
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const t = useT();
  const l = t.legal;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = user?.termsAccepted === false;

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
          <DialogTitle>{l.gateTitle}</DialogTitle>
          <DialogDescription>{l.gateBody}</DialogDescription>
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
