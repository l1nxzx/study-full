import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { CircleCheck, Users } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { AuthLayout } from "./AuthLayout";

// A class's invite link (/join/<code>). Everyone sees the same page: the class and a Join button.
// Signed in, Join joins. Without an account, Join goes to sign-up (no referral code needed), which
// comes back here with ?joined=1 once the account (already in the class) exists. Either way it ends
// on "You're now part of <class>", with a button into the class.
export function JoinClassPage() {
  const { code = "" } = useParams<{ code: string }>();
  const [params] = useSearchParams();
  const { isAuthenticated, isLoading: authLoading, connectionError } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinedNow, setJoinedNow] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["invite", code, isAuthenticated],
    queryFn: () => api.getInvite(code),
    enabled: !authLoading,
    retry: (count, err) => !(axios.isAxiosError(err) && err.response) && count < 3,
  });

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
      setJoinedNow(true);
    } catch (err) {
      setJoinError(getErrorMessage(err, "Couldn't join the class"));
    } finally {
      setJoining(false);
    }
  }

  const goToStudy = (classId: string) => (
    <Button asChild size="lg" className="w-full">
      <Link to={`/my-classes/${classId}`} replace>
        Go to Study
      </Link>
    </Button>
  );

  // Joined: just now on this page, or by creating an account through the link.
  if (data && isAuthenticated && (joinedNow || (params.get("joined") === "1" && data.alreadyMember))) {
    return (
      <AuthLayout title="Joined successfully" description={`You're now part of ${data.className}.`} footer={<>Notes and tests shared with the class are on its page. Your own notes and results stay private.</>}>
        <div className="space-y-6">
          <CircleCheck className="size-10 text-ok" strokeWidth={1.5} aria-hidden />
          {goToStudy(data.classId)}
        </div>
      </AuthLayout>
    );
  }

  let body;
  if (isLoading) body = <Skeleton className="h-24 w-full" />;
  else if (error || !data) body = <InlineError>{getErrorMessage(error, "This invite link doesn't work.")}</InlineError>;
  else {
    const unavailable =
      data.unavailable === "full" ? "This class is full." : data.unavailable === "off" ? "This invite link doesn't work anymore. Ask your class for a new one." : null;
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
              {data.memberCount} of {data.maxMembers} people{data.adminName ? ` · run by ${data.adminName}` : ""}
            </p>
          </div>
        </div>
        {data.alreadyMember ? (
          <Button asChild className="w-full">
            <Link to={`/my-classes/${data.classId}`}>You're in this class: open it</Link>
          </Button>
        ) : unavailable ? (
          <InlineError>{unavailable}</InlineError>
        ) : (
          <>
            <p className="text-[0.8125rem] text-fg-muted">You'll see the notes and tests shared with the class. Your own notes and results stay private.</p>
            {cantSignUp ? (
              <p className="text-[0.8125rem] text-fg-muted">This class can't bring in new accounts anymore. If you have an account, sign in to join.</p>
            ) : (
              <Button className="w-full" size="lg" onClick={() => void join()} disabled={joining}>
                {joining ? "Joining..." : "Join class"}
              </Button>
            )}
            {!isAuthenticated && !cantSignUp && (
              <p className="text-meta text-fg-faint">You'll create an account first. It takes a minute and needs no referral code.</p>
            )}
            <InlineError>{joinError}</InlineError>
          </>
        )}
      </div>
    );
  }

  return (
    <AuthLayout
      title="Join a class"
      description="You've been invited to a class on Study."
      footer={
        isAuthenticated ? (
          <Link to="/dashboard" className="font-medium text-accent underline-offset-4 hover:underline">
            Go to Study
          </Link>
        ) : (
          <>
            Already have an account?{" "}
            <Link to={`/login?next=${next}`} className="font-medium text-accent underline-offset-4 hover:underline">
              Sign in
            </Link>
          </>
        )
      }
    >
      {body}
    </AuthLayout>
  );
}
