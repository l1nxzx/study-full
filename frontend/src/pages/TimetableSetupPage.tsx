import { CircleCheck } from "lucide-react";
import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { EdupageLinkGuide } from "@/components/shared/EdupageLinkGuide";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useScheduleIntegrationStatus } from "@/hooks/useScheduleIntegration";
import { TimetableConnectForm } from "@/components/timetable/TimetableConnectForm";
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
  const [done, setDone] = useState(false);

  if (authLoading || (isAuthenticated && isLoading)) return <StartupScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  // Already connected (in Settings, or earlier): nothing to do here.
  if (status?.connected && !done) return <Navigate to={next} replace />;



  if (done) {
    return (
      <AuthLayout title={t.doneTitle} description={t.doneText} footer={null}>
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
      <div className="mt-8 border-t border-rule pt-6">
        <p className="mb-3 text-sm font-medium text-fg">{t.pasteTitle}</p>
        <TimetableConnectForm onConnected={() => setDone(true)} />
        <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => navigate(next, { replace: true })}>
          {t.skip}
        </Button>
      </div>
    </AuthLayout>
  );
}

// Only a path in this app (never another site).
function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}
