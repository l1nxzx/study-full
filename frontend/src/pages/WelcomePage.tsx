import { Check } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { StartupScreen } from "@/components/shared/StartupScreen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { usePreferences } from "@/hooks/usePreferences";
import { useUpdateProfile } from "@/hooks/useUpdateProfile";
import { LOCALES, useLocale, useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { AuthLayout } from "./AuthLayout";

// Right after signing up (with a referral code or through a class's invite): the language, then
// your name. Then on to `next`: adding your timetable, or the class's own questions first.
// The step is in the address (?step=name), because choosing a language builds the page again.
export function WelcomePage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const t = useT().account.welcome;
  const names = useT().common.languageNames;
  const locale = useLocale();
  const { updatePreferences } = usePreferences();
  const updateProfile = useUpdateProfile();
  const [name, setName] = useState(user?.name ?? "");
  const next = safeNext(params.get("next"));
  const step = params.get("step") === "name" ? "name" : "language";

  if (isLoading) return <StartupScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  function goToName() {
    // Saved to the account even when it's the one already showing.
    updatePreferences({ language: locale });
    setParams({ next, step: "name" }, { replace: true });
  }

  function submitName(e: FormEvent) {
    e.preventDefault();
    const value = name.trim();
    if (!value) return navigate(next, { replace: true });
    updateProfile.mutate(value, { onSuccess: () => navigate(next, { replace: true }) });
  }

  if (step === "language") {
    return (
      <AuthLayout hideLanguage title={t.languageTitle} description={t.languageText} footer={<>{t.languageFooter}</>}>
        <div className="space-y-2" role="radiogroup" aria-label={t.languageTitle}>
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={locale === l}
              lang={l}
              onClick={() => updatePreferences({ language: l })}
              className={cn(
                "flex h-12 w-full items-center justify-between rounded-md border px-4 text-left text-[0.9375rem] transition-colors",
                locale === l ? "border-accent-fill bg-accent-fill/15 text-fg" : "border-rule-strong text-fg-muted hover:bg-tint hover:text-fg"
              )}
            >
              {names[l]}
              {locale === l && <Check className="size-4 text-accent" />}
            </button>
          ))}
        </div>
        <Button size="lg" className="mt-6 w-full" onClick={goToName}>
          {t.continue}
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t.nameTitle} description={t.nameText} footer={<>{t.nameFooter}</>}>
      <form onSubmit={submitName} className="space-y-4">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} aria-label={t.nameTitle} maxLength={60} autoFocus autoComplete="given-name" />
        <InlineError>{updateProfile.error ? getErrorMessage(updateProfile.error, t.couldNotSave) : null}</InlineError>
        <Button type="submit" size="lg" className="w-full" disabled={updateProfile.isPending}>
          {t.continue}
        </Button>
        <Button type="button" variant="ghost" className="w-full" onClick={() => navigate(next, { replace: true })}>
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
