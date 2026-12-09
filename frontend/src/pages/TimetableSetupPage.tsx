import { CircleCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { EdupageLinkGuide } from "@/components/shared/EdupageLinkGuide";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { useConnectSchedule, useScheduleIntegrationStatus } from "@/hooks/useScheduleIntegration";
import { useT } from "@/i18n";
import { AuthLayout } from "./AuthLayout";

// The last step of signing up or joining a class: adding your own EduPage timetable link, with a
// guide to finding it. Skippable (Settings has the same). /welcome/timetable?next=<where to go>
// and, after joining a class, &joined=<class name>.
export function TimetableSetupPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const t = useT().account.timetableGuide;
  const next = safeNext(params.get("next"));
  const joined = params.get("joined");
  const { data: status, isLoading } = useScheduleIntegrationStatus();
  const connect = useConnectSchedule();
  const [url, setUrl] = useState("");
  const [done, setDone] = useState(false);

  if (authLoading || (isAuthenticated && isLoading)) return <StartupScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  // Already connected (in Settings, or earlier): nothing to do here.
  if (status?.connected && !done) return <Navigate to={next} replace />;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (url.trim()) connect.mutate(url.trim(), { onSuccess: () => setDone(true) });
  }

  if (done) {
    return (
      <AuthLayout title={t.doneTitle} description={t.doneText} footer={<>{t.doneFooter}</>}>
        <div className="space-y-6">
          <CircleCheck className="size-10 text-ok" strokeWidth={1.5} aria-hidden />
          <Button size="lg" className="w-full" onClick={() => navigate(next, { replace: true })}>
            {t.continue}
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout wide title={t.title} description={joined ? `${t.joined(joined)} ${t.description}` : t.description} footer={<>{t.footer}</>}>
      <EdupageLinkGuide />
      <form onSubmit={submit} className="mt-8 border-t border-rule pt-6">
        <label htmlFor="ics" className="text-sm font-medium text-fg">
          {t.pasteTitle}
        </label>
        <p className="mt-0.5 text-[0.8125rem] text-fg-muted">{t.pasteText}</p>
        <Input id="ics" className="mt-3" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." inputMode="url" autoComplete="off" />
        <InlineError className="mt-2">{connect.error ? getErrorMessage(connect.error, t.couldNotConnect) : null}</InlineError>
        <Button type="submit" size="lg" className="mt-4 w-full" disabled={!url.trim() || connect.isPending}>
          {connect.isPending ? t.connecting : t.connect}
        </Button>
        <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => navigate(next, { replace: true })}>
          {t.skip}
        </Button>
      </form>
    </AuthLayout>
  );
}

// Only a path in this app (never another site).
function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}
