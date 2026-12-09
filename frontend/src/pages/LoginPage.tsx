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
import { nextPath, withNext } from "@/lib/nextPath";

export function LoginPage() {
  const { login, isAuthenticated, isLoading, connectionError } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [params] = useSearchParams();
  const next = nextPath(params);

  if (isAuthenticated) {
    return <Navigate to={next} replace />;
  }

  // A saved session is still being checked: wait for it instead of showing the form.
  if (isLoading || connectionError) return <StartupScreen />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await login(email, password);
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
          {t.shell.login.noAccount}{" "}
          <Link to={withNext("/register", params)} className="font-medium text-accent underline-offset-4 hover:underline">
            {t.shell.login.createOne}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {params.get("reason") === "disabled" && !error && (
          <InlineError>{t.shell.login.disabled}</InlineError>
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
      </form>
    </AuthLayout>
  );
}
