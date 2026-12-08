import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Users } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { AuthLayout } from "./AuthLayout";

// A class's invite link (/join/<code>). Anyone can see which class it is; joining needs an account,
// which can be made here without a referral code (the class lets you in).
export function JoinClassPage() {
  const { code = "" } = useParams<{ code: string }>();
  const { isAuthenticated, isLoading: authLoading, connectionError } = useAuth();
  const navigate = useNavigate();
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["invite", code, isAuthenticated],
    queryFn: () => api.getInvite(code),
    enabled: !authLoading,
    retry: (count, err) => !(axios.isAxiosError(err) && err.response) && count < 3,
  });

  if (authLoading || connectionError) return <StartupScreen />;
  const next = encodeURIComponent(`/join/${code}`);

  async function join() {
    setJoining(true);
    setJoinError(null);
    try {
      const { classId } = await api.joinClass(code);
      navigate(`/my-classes/${classId}`, { replace: true });
    } catch (err) {
      setJoinError(getErrorMessage(err, "Couldn't join the class"));
      setJoining(false);
    }
  }

  let body;
  if (isLoading) body = <Skeleton className="h-24 w-full" />;
  else if (error || !data) body = <InlineError>{getErrorMessage(error, "This invite link doesn't work.")}</InlineError>;
  else {
    const unavailable =
      data.unavailable === "full"
        ? "This class is full."
        : data.unavailable === "off"
          ? "This invite link doesn't work anymore. Ask your class for a new one."
          : null;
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
        ) : isAuthenticated ? (
          <>
            <p className="text-[0.8125rem] text-fg-muted">You'll see the notes and tests shared with the class. Your own notes and results stay private.</p>
            <Button className="w-full" onClick={() => void join()} disabled={joining}>
              {joining ? "Joining..." : "Join class"}
            </Button>
            <InlineError>{joinError}</InlineError>
          </>
        ) : (
          <div className="space-y-2">
            {data.canSignUp ? (
              <Button asChild className="w-full">
                <Link to={`/register?invite=${code}`}>Create an account and join</Link>
              </Button>
            ) : (
              <p className="text-[0.8125rem] text-fg-muted">This class can't bring in new accounts anymore; sign in if you have one.</p>
            )}
            <Button asChild variant="outline" className="w-full">
              <Link to={`/login?next=${next}`}>I have an account: sign in</Link>
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <AuthLayout title="Join a class" description="You've been invited to a class on Study." footer={<Link to="/dashboard" className="font-medium text-accent underline-offset-4 hover:underline">Go to Study</Link>}>
      {body}
    </AuthLayout>
  );
}
