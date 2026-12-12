import { type FormEvent, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as classApi from "@/api/classGroups";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { InlineError } from "@/components/shared/EmptyState";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { AuthLayout } from "./AuthLayout";
import { getErrorMessage } from "@/api/client";
import { useAuth } from "@/hooks/useAuth";
import { useT } from "@/i18n";
import { nextPath, withNext } from "@/lib/nextPath";

export function RegisterPage() {
  const { register, isAuthenticated, isLoading, connectionError } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const [params] = useSearchParams();
  const next = nextPath(params);
  // Signing up through a class's invite link: no referral code; the account joins the class.
  const invite = params.get("invite");
  const { data: inviteInfo } = useQuery({ queryKey: ["invite", invite], queryFn: () => classApi.getInvite(invite!), enabled: Boolean(invite), retry: false });
  // After signing up through a class: the invite page, which now says you've joined.
  // Otherwise: adding your timetable first (skippable), then where you were going.
  const target = invite ? `/join/${invite}?joined=1` : `/welcome/timetable?next=${encodeURIComponent(next)}`;
  // First the language and your name (pages/WelcomePage.tsx), then on to that.
  const welcome = `/welcome?next=${encodeURIComponent(target)}`;
  const [justSignedUp, setJustSignedUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  // Both must be ticked (the server checks too): the Terms of use and Privacy policy, and the age
  // (16, or a parent's or guardian's consent: GDPR article 8 as set in Slovakia).
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isAuthenticated) {
    // Signed in by this sign-up: the welcome steps; already signed in before: straight on.
    return <Navigate to={justSignedUp ? welcome : target} replace />;
  }

  // A saved session is still being checked: wait for it instead of showing the form.
  if (isLoading || connectionError) return <StartupScreen />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      setJustSignedUp(true);
      await register(email, password, invite ? { classInvite: invite } : { referralCode });
      navigate(welcome);
    } catch (err) {
      setJustSignedUp(false);
      setError(getErrorMessage(err, t.shell.register.failed));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title={invite ? t.shell.register.titleInvite : t.shell.register.title}
      description={invite ? t.shell.register.descriptionInvite(inviteInfo?.className) : t.shell.register.description}
      footer={
        <>
          {t.shell.auth.haveAccount}{" "}
          <Link to={invite ? `/login?next=${encodeURIComponent(`/join/${invite}`)}` : withNext("/login", params)} className="font-medium text-accent underline-offset-4 hover:underline">
            {t.shell.register.logIn}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field label={t.shell.auth.email} htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        {invite ? null : (
          <Field label={t.shell.register.referralCode} htmlFor="referral" hint={t.shell.register.referralHint}>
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
        <Field label={t.shell.auth.password} htmlFor="password" hint={t.shell.register.passwordHint}>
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
        <div className="space-y-3 text-[0.8125rem] leading-snug text-fg-muted">
          <label className="flex items-start gap-3">
            <Checkbox className="mt-0.5" checked={acceptTerms} onCheckedChange={(v) => setAcceptTerms(v === true)} />
            <span>
              {t.legal.acceptTerms}
              <Link to="/terms" target="_blank" className="text-accent underline-offset-4 hover:underline">
                {t.legal.acceptTermsLink}
              </Link>
              {t.legal.acceptTermsAnd}
              <Link to="/privacy" target="_blank" className="text-accent underline-offset-4 hover:underline">
                {t.legal.acceptPrivacyLink}
              </Link>
              .
            </span>
          </label>
          <label className="flex items-start gap-3">
            <Checkbox className="mt-0.5" checked={ageConfirmed} onCheckedChange={(v) => setAgeConfirmed(v === true)} />
            <span>{t.legal.ageConfirm}</span>
          </label>
        </div>
        <InlineError>{error}</InlineError>
        <Button type="submit" className="w-full" size="lg" disabled={isSubmitting || !acceptTerms || !ageConfirmed}>
          {isSubmitting ? t.shell.register.submitting : t.shell.register.submit}
        </Button>
      </form>
    </AuthLayout>
  );
}
