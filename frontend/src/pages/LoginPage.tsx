import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { InlineError } from "@/components/shared/EmptyState";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { AuthLayout } from "./AuthLayout";
import { getErrorMessage } from "@/api/client";
import { useAuth } from "@/hooks/useAuth";
import { useT } from "@/i18n";
import { formatDateLong } from "@/lib/date";
import { nextPath, withNext } from "@/lib/nextPath";

export function LoginPage() {
  const { login, isAuthenticated, isLoading, connectionError } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Waiting to be deleted: offered to restore it (when it will be deleted for good).
  const [pendingDeletion, setPendingDeletion] = useState<string | null>(null);
  const [disabledMessage] = useState(() => {
    try {
      const m = sessionStorage.getItem("study.disabledMessage");
      sessionStorage.removeItem("study.disabledMessage");
      return m || null;
    } catch {
      return null;
    }
  });
  const [params] = useSearchParams();
  const next = nextPath(params);

  if (isAuthenticated) {
    return <Navigate to={next} replace />;
  }

  // A saved session is still being checked: wait for it instead of showing the form.
  if (isLoading || connectionError) return <StartupScreen />;

  async function handleSubmit(e: FormEvent, restore = false) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await login(email, password, { restore });
      if (result.pendingDeletion) {
        setPendingDeletion(result.pendingDeletion.purgeAt);
        return;
      }
      navigate(next);
    } catch (err) {
      setError(getErrorMessage(err, t.shell.login.failed));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title={t.shell.login.title}
      description={t.shell.login.description}
      footer={
        <>
          {t.support.loginHelp}{" "}
          <Link to="/support" className="font-medium text-accent underline-offset-4 hover:underline">
            {t.support.link}
          </Link>
        </>
      }
    >
      {pendingDeletion ? (
        <div className="space-y-5">
          <p className="text-sm leading-relaxed text-fg">{t.shell.login.pendingDeletion(formatDateLong(pendingDeletion.slice(0, 10)))}</p>
          <InlineError>{error}</InlineError>
          <Button className="w-full" size="lg" disabled={isSubmitting} onClick={(e) => void handleSubmit(e, true)}>
            {isSubmitting ? t.shell.login.restoring : t.shell.login.restore}
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => { setPendingDeletion(null); setPassword(""); }}>
            {t.shell.login.keepDeleting}
          </Button>
        </div>
      ) : (
      <form onSubmit={handleSubmit} className="space-y-5">
        {params.get("reason") === "disabled" && !error && (
          <InlineError>{disabledMessage ?? t.shell.login.disabled}</InlineError>
        )}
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
        <Field label={t.shell.auth.password} htmlFor="password">
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <InlineError>{error}</InlineError>
        <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
          {isSubmitting ? t.shell.login.submitting : t.shell.login.submit}
        </Button>
        <p className="text-center text-[0.8125rem] text-fg-muted">
          {t.shell.login.noAccount}{" "}
          <Link to={withNext("/register", params)} className="font-medium text-accent underline-offset-4 hover:underline">
            {t.shell.login.createOne}
          </Link>
        </p>
      </form>
      )}
    </AuthLayout>
  );
}
