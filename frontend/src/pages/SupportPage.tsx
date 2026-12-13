import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import * as supportApi from "@/api/support";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { intlLocale, useT } from "@/i18n";
import { countries } from "@/lib/countries";
import { AuthLayout } from "./AuthLayout";

const CATEGORIES: supportApi.SupportCategory[] = ["login", "recovery", "bug", "other"];

// The support form. Open to everyone: sign-in problems are exactly when someone has no session.
// Whatever is sent, the answer is the same, so the form never tells a visitor whether an account
// exists or whether the details they gave fit it. Answers go out by email, by hand (no outgoing mail).
export function SupportPage() {
  const t = useT();
  const s = t.support;
  const { user } = useAuth();
  const [category, setCategory] = useState<supportApi.SupportCategory>("login");
  // Filled in with the account's email for someone signed in, until they type their own.
  const [typedEmail, setTypedEmail] = useState<string | null>(null);
  const replyEmail = typedEmail ?? user?.email ?? "";
  const [message, setMessage] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [device, setDevice] = useState("");
  const [country, setCountry] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [reference, setReference] = useState<string | null>(null);

  const recovery = category === "recovery";
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear - 2024 + 1 }, (_, i) => String(thisYear - i));
  const monthNames = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(intlLocale(), { month: "long" }));
  const complete = !recovery || (accountEmail.trim() !== "" && device.trim().length >= 2 && country !== "" && month !== "" && year !== "");
  const home = user ? "/dashboard" : "/login";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending || !complete) return;
    setSending(true);
    setError(null);
    try {
      const result = await supportApi.sendSupportRequest({
        category,
        replyEmail: replyEmail.trim(),
        message: message.trim(),
        ...(recovery ? { recovery: { accountEmail: accountEmail.trim(), device: device.trim(), country, signupMonth: Number(month), signupYear: Number(year) } } : {}),
        ...(website ? { website } : {}),
      });
      setReference(result.reference);
    } catch (err) {
      setError(getErrorMessage(err, s.failed));
    } finally {
      setSending(false);
    }
  }

  const footer = (
    <Link to={home} className="font-medium text-accent underline-offset-4 hover:underline">
      {user ? s.backToApp : s.backToLogin}
    </Link>
  );

  if (reference) {
    return (
      <AuthLayout title={s.sentTitle} description={s.sentBody} footer={footer}>
        <div className="space-y-5">
          <div>
            <p className="text-[0.8125rem] font-medium text-fg-muted">{s.reference}</p>
            <p className="mt-1 font-mono text-lg tracking-wider text-fg">{reference}</p>
            <p className="mt-1 text-xs text-fg-faint">{s.referenceHint}</p>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              setReference(null);
              setMessage("");
              setAccountEmail("");
              setDevice("");
              setCountry("");
              setMonth("");
              setYear("");
            }}
          >
            {s.newRequest}
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={s.title} description={s.description} footer={footer}>
      <form onSubmit={submit} className="space-y-5">
        <Field label={s.category} htmlFor="support-category">
          <Select value={category} onValueChange={(v) => setCategory(v as supportApi.SupportCategory)}>
            <SelectTrigger id="support-category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {s.categories[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={s.replyEmail} htmlFor="support-email" hint={s.replyEmailHint}>
          <Input id="support-email" type="email" autoComplete="email" required maxLength={200} value={replyEmail} onChange={(e) => setTypedEmail(e.target.value)} />
        </Field>
        {recovery && (
          <fieldset className="space-y-4 rounded-md border border-rule p-4">
            <legend className="px-1 text-[0.8125rem] font-medium text-fg">{s.recoveryTitle}</legend>
            <p className="text-sm text-fg-muted">{s.recoveryHint}</p>
            <Field label={s.accountEmail} htmlFor="support-account-email">
              <Input id="support-account-email" type="email" required maxLength={200} value={accountEmail} onChange={(e) => setAccountEmail(e.target.value)} />
            </Field>
            <Field label={s.device} htmlFor="support-device">
              <Input id="support-device" required maxLength={120} placeholder={s.devicePlaceholder} value={device} onChange={(e) => setDevice(e.target.value)} />
            </Field>
            <Field label={s.country} htmlFor="support-country">
              <Select value={country} onValueChange={setCountry}>
                <SelectTrigger id="support-country">
                  <SelectValue placeholder={s.countryPlaceholder} />
                </SelectTrigger>
                <SelectContent>
                  {countries().map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={s.signupMonth} htmlFor="support-month">
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger id="support-month">
                    <SelectValue placeholder={s.monthPlaceholder} />
                  </SelectTrigger>
                  <SelectContent>
                    {monthNames.map((name, i) => (
                      <SelectItem key={name} value={String(i + 1)}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label={s.signupYear} htmlFor="support-year">
                <Select value={year} onValueChange={setYear}>
                  <SelectTrigger id="support-year">
                    <SelectValue placeholder={s.yearPlaceholder} />
                  </SelectTrigger>
                  <SelectContent>
                    {years.map((y) => (
                      <SelectItem key={y} value={y}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </fieldset>
        )}
        <Field label={s.message} htmlFor="support-message">
          <Textarea id="support-message" required minLength={10} maxLength={4000} rows={6} placeholder={s.messagePlaceholder} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        {/* A field only a script fills in: people can't see it or reach it with the keyboard. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <input tabIndex={-1} autoComplete="off" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>
        <InlineError>{error}</InlineError>
        <Button type="submit" className="w-full" size="lg" disabled={sending || !complete || message.trim().length < 10}>
          {sending ? s.sending : s.send}
        </Button>
      </form>
    </AuthLayout>
  );
}
