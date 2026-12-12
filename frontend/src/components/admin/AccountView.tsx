import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useAccountParam } from "@/hooks/useAccountParam";
import * as adminApi from "@/api/admin";
import { getErrorMessage } from "@/api/client";
import { ResetPasswordDialog } from "@/components/admin/ResetPasswordDialog";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { dateLocale, tr, useT } from "@/i18n";
import { cn } from "@/lib/utils";

// One account, everything about it (backend services/admin.service.ts accountDetail): status and
// actions, its risk score and why, how it signed up and last signed in, its devices and addresses,
// the accounts linked to it, usage, classes, security events and what was done to it. Opened from
// any email in the admin panel (AccountLink); it lives in the address (?account=<id>), so the
// system Back button returns to where it was opened from.

const ago = (iso: string | null | undefined) => (iso ? formatDistanceToNow(parseISO(iso), { addSuffix: true, locale: dateLocale() }) : "");
const day = (iso: string | null | undefined) => (iso ? format(parseISO(iso), tr().account.admin.whenPattern, { locale: dateLocale() }) : "");

/** An email that opens the account. Without the id, it is found by the email in the account list. */
export function AccountLink({ userId, email, className }: { userId?: string | null; email: string | null; className?: string }) {
  const { open } = useAccountParam();
  const users = useQuery({ queryKey: ["admin", "users"], queryFn: adminApi.listUsers, staleTime: 60_000, enabled: !userId && Boolean(email) });
  const id = userId ?? users.data?.find((u) => u.email === email)?.id ?? null;
  if (!id) return <span className={className}>{email ?? "?"}</span>;
  return (
    <button type="button" onClick={() => open(id)} className={cn("text-left underline decoration-rule-strong underline-offset-4 hover:text-accent hover:decoration-accent", className)}>
      {email ?? id}
    </button>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="section-title border-b border-rule pb-2">{title}</h2>
      {hint && <p className="mt-2 text-meta text-fg-faint">{hint}</p>}
      {children}
    </section>
  );
}

function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="divide-y divide-rule">
      {rows.map(([k, v]) => (
        <div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2 text-[0.8125rem]">
          <dt className="text-fg-muted">{k}</dt>
          <dd className="min-w-0 text-right text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

type Pending = "disable" | null;

export function AccountView({ id }: { id: string }) {
  const t = useT();
  const v = t.account.accountView;
  const s = t.account.security;
  const a = t.account.admin;
  const { user: me } = useAuth();
  const { close } = useAccountParam();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, isPending, error } = useQuery({ queryKey: ["admin", "account", id], queryFn: () => adminApi.getAccount(id), staleTime: 0 });
  const [pending, setPending] = useState<Pending>(null);
  const [reason, setReason] = useState("");
  const [resetFor, setResetFor] = useState<{ id: string; email: string } | null>(null);
  const [historyShown, setHistoryShown] = useState(100);

  const act = useMutation({
    mutationFn: async (kind: "disable" | "enable" | "end" | "trust" | "untrust" | "risk" | "undelete") => {
      if (kind === "disable") await adminApi.setDisabled(id, true, reason.trim() || undefined);
      else if (kind === "enable") await adminApi.setDisabled(id, false);
      else if (kind === "end") await adminApi.endSessions(id);
      else if (kind === "trust" || kind === "untrust") await adminApi.setTrusted(id, kind === "trust");
      else if (kind === "risk") await adminApi.resetRisk(id);
      else await adminApi.cancelDeletion(id);
    },
    onSuccess: () => {
      setPending(null);
      setReason("");
      toast({ title: v.done });
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (err) => toast({ title: v.failed, description: getErrorMessage(err), variant: "destructive" }),
  });

  const back = (
    <button type="button" onClick={() => (window.history.length > 1 ? window.history.back() : close())} className="-ml-2 mb-4 flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-fg-muted hover:bg-tint hover:text-fg">
      <ArrowLeft className="size-4" />
      {v.back}
    </button>
  );
  if (isPending) return <div className="mt-6">{back}<Skeleton className="h-40 w-full" /></div>;
  if (error || !data) return <div className="mt-6">{back}<InlineError>{getErrorMessage(error)}</InlineError></div>;

  const isMe = data.id === me?.id;
  // Everything that happened to the account, newest first: its own activity, your actions on it,
  // and its security events.
  const history = [
    ...data.activity.map((x) => ({
      id: `u-${x.id}`,
      at: x.at,
      kind: "account" as const,
      label: (v.activityTypes as Record<string, string>)[x.type] ?? x.type,
      by: null,
      detail: [x.detail, x.device, x.ip].filter(Boolean).join(" · "),
    })),
    ...data.actions.map((x) => ({
      id: `a-${x.id}`,
      at: x.at,
      kind: "admin" as const,
      label: (a.auditActions as Record<string, string>)[x.action] ?? x.action,
      by: x.actorId === me?.id ? v.byYou : v.by(x.actorId === "system" ? v.system : x.actorId),
      detail: x.detail && typeof x.detail === "object" ? Object.values(x.detail as Record<string, unknown>).filter((d) => typeof d === "string" || typeof d === "number").join(" · ") : "",
    })),
    ...data.events.map((e) => ({
      id: `s-${e.id}`,
      at: e.at,
      kind: "security" as const,
      label: (s.types as Record<string, string>)[e.type] ?? e.type,
      by: null,
      detail: [e.detail, e.path, e.ip].filter(Boolean).join(" · "),
    })),
  ].sort((x, y) => y.at.localeCompare(x.at));
  const locked = isMe || data.role === "superadmin";
  const status = data.disabled ? (data.disabledReason === "auto" ? v.suspendedAuto : v.disabledByYou) : v.active;
  const mb = (data.usage.storageBytes / 1024 / 1024).toFixed(1);

  return (
    <div className="mt-6">
      {back}
      <h2 className="text-lg font-semibold text-fg">{data.email}</h2>
      <p className="mt-0.5 flex flex-wrap gap-x-2 text-[0.8125rem]">
        {data.name && <span className="text-fg-muted">{data.name}</span>}
        <span className={data.disabled ? "text-bad" : "text-fg-muted"}>{isMe ? v.you : data.role === "superadmin" ? v.superadmin : status}</span>
        {data.disabled && data.disabledNote && <span className="text-fg-faint">({data.disabledNote})</span>}
        {data.trusted && <span className="text-ok">{v.trusted}</span>}
        {data.deletion && <span className="text-warn">{v.pendingDeletion(day(data.deletion.purgeAt))}</span>}
        <span className={cn("font-medium", data.risk.score >= 100 ? "text-bad" : data.risk.score >= 50 ? "text-warn" : "text-fg-faint")}>{s.score(data.risk.score)}</span>
      </p>

      {!locked && (
        <div className="mt-4 flex flex-wrap gap-2">
          {data.disabled ? (
            <Button size="sm" variant="outline" onClick={() => act.mutate("enable")} disabled={act.isPending}>{v.enable}</Button>
          ) : (
            <Button size="sm" variant="destructive" onClick={() => setPending("disable")}>{v.disable}</Button>
          )}
          <Button size="sm" variant="outline" onClick={() => act.mutate("end")} disabled={act.isPending}>{v.endSessions}</Button>
          <Button size="sm" variant="outline" onClick={() => act.mutate(data.trusted ? "untrust" : "trust")} disabled={act.isPending}>{data.trusted ? v.untrust : v.trust}</Button>
          {data.risk.score > 0 && <Button size="sm" variant="outline" onClick={() => act.mutate("risk")} disabled={act.isPending}>{v.resetRisk}</Button>}
          {data.deletion && <Button size="sm" variant="outline" onClick={() => act.mutate("undelete")} disabled={act.isPending}>{v.cancelDeletion}</Button>}
          <Button size="sm" variant="ghost" onClick={() => setResetFor({ id: data.id, email: data.email })}>{v.resetPassword}</Button>
        </div>
      )}

      <div className="mt-10">
        <Section title={v.history} hint={v.historyHint}>
          {history.length === 0 ? (
            <p className="py-3 text-sm text-fg-faint">{v.noHistory}</p>
          ) : (
            <ul className="max-h-[28rem] divide-y divide-rule overflow-y-auto">
              {history.slice(0, historyShown).map((h) => (
                <li key={h.id} className="flex items-baseline gap-3 py-2 text-[0.8125rem]">
                  <span className="w-28 shrink-0 text-meta text-fg-faint tabular">{day(h.at)}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cn(h.kind === "security" ? "text-warn" : h.kind === "admin" ? "text-accent" : "text-fg")}>{h.label}</span>
                    {h.by && <span className="text-fg-faint"> {h.by}</span>}
                    {h.detail && <span className="block truncate text-meta text-fg-faint">{h.detail}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {history.length > historyShown && (
            <Button variant="link" size="sm" className="mt-2" onClick={() => setHistoryShown((n) => n + 100)}>
              {v.showMore}
            </Button>
          )}
        </Section>
      </div>

      <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
        <Section title={v.risk} hint={v.riskLine(data.risk.score, data.risk.peak)}>
          {data.risk.reasons.length === 0 ? (
            <p className="py-3 text-sm text-fg-faint">{v.noReasons}</p>
          ) : (
            <ul className="divide-y divide-rule">
              {data.risk.reasons.map((r, i) => (
                <li key={`${r.at}-${i}`} className="flex items-baseline justify-between gap-3 py-2 text-[0.8125rem]">
                  <span className="min-w-0">
                    <span className="text-fg">{(s.types as Record<string, string>)[r.rule] ?? r.rule}</span>
                    <span className="font-medium text-warn"> +{r.points}</span>
                    {r.detail && <span className="block truncate text-meta text-fg-faint">{r.detail}</span>}
                  </span>
                  <span className="shrink-0 text-meta text-fg-faint">{ago(r.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={v.account}>
          <Facts
            rows={[
              [v.created, day(data.createdAt)],
              [v.via, data.signedUpThroughClass ? v.viaClass : data.referralCodeId ? v.viaCode(data.referralCodeId) : "-"],
              [v.signup, data.signup ? `${data.signup.device}, ${data.signup.ip ?? "?"}${data.signup.timeZone ? `, ${data.signup.timeZone}` : ""}` : "-"],
              [v.lastLogin, data.lastLogin ? `${ago(data.lastLogin.at)}: ${data.lastLogin.device}, ${data.lastLogin.ip ?? "?"}` : "-"],
              [v.terms, data.termsAcceptedAt ? day(data.termsAcceptedAt) : v.never],
              [v.lastExport, data.lastExportAt ? day(data.lastExportAt) : v.never],
            ]}
          />
        </Section>

        <Section title={v.usage}>
          <Facts
            rows={[
              [v.notes, data.usage.notes],
              [v.files, `${data.usage.files} · ${v.storage(mb)}`],
              [v.publicLinks, data.usage.publicLinks],
              [v.tests, data.usage.tests],
              [v.attempts, data.usage.attempts],
              [v.tasks, data.usage.tasks],
              [v.chats, data.usage.conversations],
              ...data.usage.aiLast7Days.map((d) => [`${v.ai}: ${d.day}`, v.aiDay(d.units, d.requests)] as [string, string]),
            ]}
          />
        </Section>

        <Section title={v.related} hint={v.relatedHint}>
          {data.related.length === 0 ? (
            <p className="py-3 text-sm text-fg-faint">{v.noRelated}</p>
          ) : (
            <ul className="divide-y divide-rule">
              {data.related.map((r) => (
                <li key={r.userId} className="py-2 text-[0.8125rem]">
                  <AccountLink userId={r.userId} email={r.email} className="text-fg" />
                  <span className={cn("block text-meta", r.links.includes("device") ? "text-warn" : "text-fg-faint")}>
                    {r.links.map((l) => (l === "device" ? v.linkDevice : v.linkIp(l.slice(3)))).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={v.devices}>
          <ul className="divide-y divide-rule">
            {data.devices.map((d) => (
              <li key={d.key} className="py-2 text-[0.8125rem]">
                <span className="text-fg">{d.device}</span>
                <span className="text-fg-muted"> · {v.times(d.seen)}</span>
                <span className="block text-meta text-fg-faint">
                  {[d.timeZone, d.screen, d.language?.split(",")[0], d.lastIp].filter(Boolean).join(" · ")}
                </span>
                <span className="block text-meta text-fg-faint">
                  {v.firstSeen} {ago(d.firstSeen)} · {v.lastSeen} {ago(d.lastSeen)}
                </span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={v.addresses}>
          <ul className="divide-y divide-rule">
            {data.ips.map((ip) => (
              <li key={ip.ip} className="flex items-baseline justify-between gap-3 py-2 text-[0.8125rem]">
                <span className="min-w-0">
                  <span className="font-mono text-fg">{ip.ip}</span>
                  <span className="text-fg-muted"> · {v.times(ip.seen)}</span>
                  <span className="block text-meta text-fg-faint">{ip.lastDevice}</span>
                </span>
                <span className="shrink-0 text-meta text-fg-faint">{ago(ip.lastSeen)}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={v.classes}>
          {data.classes.length === 0 ? (
            <p className="py-3 text-sm text-fg-faint">{v.noClasses}</p>
          ) : (
            <ul className="divide-y divide-rule">
              {data.classes.map((c) => (
                <li key={c.classId} className="flex justify-between gap-3 py-2 text-[0.8125rem]">
                  <span className="text-fg">{c.name}</span>
                  <span className="text-meta text-fg-faint">{c.role === "admin" ? v.admin : v.member} · {day(c.joinedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

      </div>

      <Dialog open={pending === "disable"} onOpenChange={(o) => !o && !act.isPending && setPending(null)}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act.mutate("disable");
            }}
            className="flex flex-col gap-5"
          >
            <DialogHeader>
              <DialogTitle>{v.disableTitle(data.email)}</DialogTitle>
              <DialogDescription>{v.disableText}</DialogDescription>
            </DialogHeader>
            <Field label={v.reason} htmlFor="disable-reason">
              <Input id="disable-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setPending(null)} disabled={act.isPending}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variant="destructive" disabled={act.isPending}>
                {v.disable}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ResetPasswordDialog user={resetFor} onClose={() => setResetFor(null)} />
    </div>
  );
}
