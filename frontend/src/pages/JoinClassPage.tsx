import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { CircleCheck, Users } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useClassQuestions } from "@/hooks/useClassGroups";
import { useScheduleIntegrationStatus } from "@/hooks/useScheduleIntegration";
import { GroupSetup } from "@/components/classes/GroupSetup";
import { useT } from "@/i18n";
import type { InvitePreview } from "@/types";
import { AuthLayout } from "./AuthLayout";

// A class's invite link (/join/<code>). Everyone sees the same page: the class and a Join button.
// Signed in, Join joins. Without an account, Join goes to sign-up (no referral code needed), which
// comes back here with ?joined=1 once the account (already in the class) exists. Either way it ends
// on "You're now part of <class>", with a button into the class.
export function JoinClassPage() {
  const { code = "" } = useParams<{ code: string }>();
  const [params, setParams] = useSearchParams();
  const { isAuthenticated, isLoading: authLoading, connectionError } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const queryClient = useQueryClient();
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinedNow, setJoinedNow] = useState(false);
  // After joining, a class with a shared timetable may first ask which groups you're in.
  const [setupDone, setSetupDone] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["invite", code, isAuthenticated],
    queryFn: () => api.getInvite(code),
    enabled: !authLoading,
    retry: (count, err) => !(axios.isAxiosError(err) && err.response) && count < 3,
  });

  const joined = Boolean(data && isAuthenticated && (joinedNow || (params.get("joined") === "1" && data.alreadyMember)));
  const { data: groups, isLoading: groupsLoading } = useClassQuestions(data?.classId, joined);
  // Then, unless you already have one, adding your own timetable (pages/TimetableSetupPage.tsx).
  const { data: schedule, isLoading: scheduleLoading } = useScheduleIntegrationStatus();

  if (authLoading || connectionError) return <StartupScreen />;
  const next = encodeURIComponent(`/join/${code}`);

  async function join() {
    if (!isAuthenticated) {
      navigate(`/register?invite=${code}`);
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      await api.joinClass(code);
      void queryClient.invalidateQueries({ queryKey: ["class-groups"] });
      // The cached invite now says you're in, so the page built again after a language switch knows.
      queryClient.setQueryData<InvitePreview>(["invite", code, isAuthenticated], (d) => (d ? { ...d, alreadyMember: true } : d));
      setJoinedNow(true);
      // Kept in the address too, so the page being built again (switching the language) continues here.
      setParams({ joined: "1" }, { replace: true });
    } catch (err) {
      setJoinError(getErrorMessage(err, t.shell.join.joinFailed));
    } finally {
      setJoining(false);
    }
  }

  const goToStudy = (classId: string) => (
    <Button asChild size="lg" className="w-full">
      <Link to={`/my-classes/${classId}`} replace>
        {t.shell.join.goToStudy}
      </Link>
    </Button>
  );

  // Joined: just now on this page, or by creating an account through the link. First the class's
  // questions about your groups, if it asks any you haven't answered.
  if (joined && data && (groupsLoading || scheduleLoading)) return <StartupScreen />;
  if (joined && data && groups && groups.unanswered.length > 0 && !setupDone && params.get("setup") !== "done") {
    const tt = t.account.classGroups;
    return (
      <AuthLayout title={tt.setupTitle} description={tt.setupDescription(data.className)} footer={<>{t.shell.join.joinedDescription(data.className)}</>}>
        <GroupSetup classId={data.classId} groups={groups} onDone={() => {
            setSetupDone(true);
            setParams({ joined: "1", setup: "done" }, { replace: true });
          }}
        />
      </AuthLayout>
    );
  }
  if (joined && data && schedule && !schedule.connected) {
    const query = new URLSearchParams({ next: `/my-classes/${data.classId}`, joined: data.className });
    return <Navigate to={`/welcome/timetable?${query}`} replace />;
  }
  if (joined && data) {
    return (
      <AuthLayout title={t.shell.join.joinedTitle} description={t.shell.join.joinedDescription(data.className)} footer={<>{t.shell.join.joinedFooter}</>}>
        <div className="space-y-6">
          <CircleCheck className="size-10 text-ok" strokeWidth={1.5} aria-hidden />
          {goToStudy(data.classId)}
        </div>
      </AuthLayout>
    );
  }

  let body;
  if (isLoading) body = <Skeleton className="h-24 w-full" />;
  else if (error || !data) body = <InlineError>{getErrorMessage(error, t.shell.join.linkBroken)}</InlineError>;
  else {
    const unavailable =
      data.unavailable === "full" ? t.shell.join.full : data.unavailable === "off" ? t.shell.join.linkOff : null;
    // Without an account the class must also still be able to take new accounts.
    const cantSignUp = !isAuthenticated && !data.canSignUp;
    body = (
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-md border border-rule p-4">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tint text-fg-muted">
            <Users className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[0.9375rem] font-medium text-fg">{data.className}</p>
            <p className="text-meta text-fg-muted">
              {t.shell.join.members(data.memberCount, data.maxMembers)}
              {data.adminName ? t.shell.join.runBy(data.adminName) : ""}
            </p>
          </div>
        </div>
        {data.alreadyMember ? (
          <Button asChild className="w-full">
            <Link to={`/my-classes/${data.classId}`}>{t.shell.join.alreadyMember}</Link>
          </Button>
        ) : unavailable ? (
          <InlineError>{unavailable}</InlineError>
        ) : (
          <>
            <p className="text-[0.8125rem] text-fg-muted">{t.shell.join.whatYouSee}</p>
            {cantSignUp ? (
              <p className="text-[0.8125rem] text-fg-muted">{t.shell.join.cantSignUp}</p>
            ) : (
              <Button className="w-full" size="lg" onClick={() => void join()} disabled={joining}>
                {joining ? t.shell.join.joining : t.shell.join.join}
              </Button>
            )}
            {!isAuthenticated && !cantSignUp && (
              <p className="text-meta text-fg-faint">{t.shell.join.accountFirst}</p>
            )}
            <InlineError>{joinError}</InlineError>
          </>
        )}
      </div>
    );
  }

  return (
    <AuthLayout
      title={t.shell.join.title}
      description={t.shell.join.description}
      footer={
        isAuthenticated ? (
          <Link to="/dashboard" className="font-medium text-accent underline-offset-4 hover:underline">
            {t.shell.join.goToStudy}
          </Link>
        ) : (
          <>
            {t.shell.auth.haveAccount}{" "}
            <Link to={`/login?next=${next}`} className="font-medium text-accent underline-offset-4 hover:underline">
              {t.shell.join.signIn}
            </Link>
          </>
        )
      }
    >
      {body}
    </AuthLayout>
  );
}
