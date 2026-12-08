import { type FormEvent, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as classApi from "@/api/classGroups";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { InlineError } from "@/components/shared/EmptyState";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { AuthLayout } from "./AuthLayout";
import { getErrorMessage } from "@/api/client";
import { useAuth } from "@/hooks/useAuth";
import { nextPath, withNext } from "@/lib/nextPath";

export function RegisterPage() {
  const { register, isAuthenticated, isLoading, connectionError } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = nextPath(params);
  // Signing up through a class's invite link: no referral code; the account joins the class.
  const invite = params.get("invite");
  const { data: inviteInfo } = useQuery({ queryKey: ["invite", invite], queryFn: () => classApi.getInvite(invite!), enabled: Boolean(invite), retry: false });
  // After signing up through a class, straight into the class.
  const target = invite && inviteInfo ? `/my-classes/${inviteInfo.classId}` : next;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={target} replace />;
  }

  // A saved session is still being checked: wait for it instead of showing the form.
  if (isLoading || connectionError) return <StartupScreen />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await register(email, password, invite ? { classInvite: invite } : { referralCode });
      navigate(target);
    } catch (err) {
      setError(getErrorMessage(err, "Could not create account"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      description={inviteInfo ? `Set up your study space and join ${inviteInfo.className}.` : "Set up your personal study space."}
      footer={
        <>
          Already have an account?{" "}
          <Link to={withNext("/login", params)} className="font-medium text-accent underline-offset-4 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        {invite ? (
          <p className="text-[0.8125rem] text-fg-muted">
            No referral code needed: you're joining {inviteInfo ? <span className="font-medium text-fg">{inviteInfo.className}</span> : "a class"} through its invite link.
          </p>
        ) : (
          <Field label="Referral code" htmlFor="referral" hint="The code you were given. Dashes and capitals don't matter.">
            <Input
              id="referral"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
              placeholder="XXXX-XXXX-XXXX"
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value)}
            />
          </Field>
        )}
        <Field label="Password" htmlFor="password" hint="At least 8 characters.">
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <InlineError>{error}</InlineError>
        <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
          {isSubmitting ? "Creating account..." : "Create account"}
        </Button>
      </form>
    </AuthLayout>
  );
}
