import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import * as authApi from "@/api/auth";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useT } from "@/i18n";
import { AuthLayout } from "./AuthLayout";

// A one-time link the superadmin emails to someone who lost access (backend
// services/passwordReset.service.ts): they choose their own password, so nobody else ever knows it.
export function ResetPasswordPage() {
  const t = useT().shell.resetPassword;
  const { token = "" } = useParams();
  const link = useQuery({ queryKey: ["reset-link", token], queryFn: () => authApi.inspectReset(token), retry: false, staleTime: Infinity });
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const footer = (
    <Link to="/login" className="font-medium text-accent underline-offset-4 hover:underline">
      {t.toLogin}
    </Link>
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== repeat) return setError(t.mismatch);
    setSaving(true);
    setError(null);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(getErrorMessage(err, t.failed));
    } finally {
      setSaving(false);
    }
  }

  if (link.isPending) return <AuthLayout title={t.title} description={t.checking} footer={footer}>{null}</AuthLayout>;
  if (link.isError) return <AuthLayout title={t.invalidTitle} description={t.invalidBody} footer={footer}>{null}</AuthLayout>;
  if (done) return <AuthLayout title={t.doneTitle} description={t.doneBody} footer={footer}>{null}</AuthLayout>;

  return (
    <AuthLayout title={t.title} description={t.description(link.data.email)} footer={footer}>
      <form onSubmit={submit} className="space-y-5">
        <Field label={t.newPassword} htmlFor="reset-password" hint={t.hint}>
          <Input id="reset-password" type="password" autoComplete="new-password" required minLength={8} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label={t.confirmPassword} htmlFor="reset-repeat">
          <Input id="reset-repeat" type="password" autoComplete="new-password" required minLength={8} maxLength={200} value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </Field>
        <InlineError>{error}</InlineError>
        <Button type="submit" className="w-full" size="lg" disabled={saving || password.length < 8}>
          {saving ? t.submitting : t.submit}
        </Button>
      </form>
    </AuthLayout>
  );
}
