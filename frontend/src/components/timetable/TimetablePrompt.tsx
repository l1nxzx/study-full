import { CalendarDays, CircleCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { EdupageLinkGuide } from "@/components/shared/EdupageLinkGuide";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { usePreferences } from "@/hooks/usePreferences";
import { useScheduleIntegrationStatus } from "@/hooks/useScheduleIntegration";
import { TimetablePromptContext } from "@/hooks/useTimetablePrompt";
import { useT } from "@/i18n";
import { POPUP_SHOWN_KEY } from "@/lib/popups";
import { TimetableConnectForm } from "./TimetableConnectForm";

// Until your EduPage timetable is connected, a window asks for it when the app opens: your
// subjects, their colours and your class's material come from it. "Later" puts it off for three
// days (saved to the account). Other places (Settings, an empty timetable, no subjects) open the
// same window. One window per visit: it marks the session, so other pop-ups wait for another one.

const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export function TimetablePromptProvider({ children }: { children: ReactNode }) {
  const t = useT().account.timetablePrompt;
  const { isAuthenticated } = useAuth();
  const { data: status } = useScheduleIntegrationStatus();
  const { preferences, updatePreferences } = usePreferences();
  const [open, setOpen] = useState(false);
  const [guide, setGuide] = useState(false);
  const [done, setDone] = useState(false);

  const snoozedUntil = preferences.timetablePromptAfter ? Date.parse(preferences.timetablePromptAfter) : 0;
  const missing = Boolean(isAuthenticated && status && !status.connected);
  useEffect(() => {
    if (!missing || Date.now() < snoozedUntil) return;
    try {
      if (sessionStorage.getItem(POPUP_SHOWN_KEY)) return;
    } catch {
      // storage unavailable: still ask
    }
    // A moment after the page settles, so it doesn't appear before it.
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(POPUP_SHOWN_KEY, "timetable");
      } catch {
        // storage unavailable
      }
      setOpen(true);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [missing, snoozedUntil]);

  function close(next: boolean) {
    if (next) return setOpen(true);
    setOpen(false);
    // Closed without connecting: ask again in three days.
    if (!done) updatePreferences({ timetablePromptAfter: new Date(Date.now() + SNOOZE_MS).toISOString() });
    setDone(false);
    setGuide(false);
  }

  return (
    <TimetablePromptContext.Provider value={() => setOpen(true)}>
      {children}
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="sm:max-w-lg">
          {done ? (
            <>
              <DialogHeader>
                <CircleCheck className="mb-1 size-9 text-ok" strokeWidth={1.5} aria-hidden />
                <DialogTitle>{t.doneTitle}</DialogTitle>
                <DialogDescription>{t.doneText}</DialogDescription>
              </DialogHeader>
              <Button size="lg" onClick={() => close(false)}>
                {t.ok}
              </Button>
            </>
          ) : (
            <>
              <DialogHeader>
                <span aria-hidden className="mb-1 flex size-10 items-center justify-center rounded-full bg-accent-fill/15 text-accent">
                  <CalendarDays className="size-5" />
                </span>
                <DialogTitle>{t.title}</DialogTitle>
                <DialogDescription>{t.text}</DialogDescription>
              </DialogHeader>
              <TimetableConnectForm onConnected={() => setDone(true)} />
              <div className="-mt-2 flex items-center justify-between gap-3">
                <Button variant="link" size="sm" className="px-0" onClick={() => setGuide((g) => !g)} aria-expanded={guide}>
                  {guide ? t.hideGuide : t.whereIsLink}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => close(false)}>
                  {t.later}
                </Button>
              </div>
              {guide && <EdupageLinkGuide />}
            </>
          )}
        </DialogContent>
      </Dialog>
    </TimetablePromptContext.Provider>
  );
}
