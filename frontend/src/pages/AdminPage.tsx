import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { ChevronDown, Search, TriangleAlert } from "lucide-react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useState, type FormEvent, type ReactNode } from "react";
import * as adminApi from "@/api/admin";
import { getErrorMessage } from "@/api/client";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { MoreMenu } from "@/components/shared/MoreMenu";
import { Figure } from "@/components/stats/Charts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { dateLocale, tr, useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { SecurityTab } from "@/components/admin/SecurityTab";
import { useAdminAlerts } from "@/hooks/useAdminAlerts";

// Superadmin only. The page is hidden from everyone else, and the server refuses every admin
// request that isn't from a superadmin's current account, so this check is for the interface only.
//
// Tabs: Overview (what needs a look, and the totals), Accounts, Classes, Codes and Activity. Each list
// is compact: one row per item, actions in the row's menu, details opened in place.

type Tab = "overview" | "security" | "accounts" | "classes" | "codes" | "activity";

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generatePassword(length = 14): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

// Labels are read from the dictionary when they are shown, so they follow the interface language.
function describeClassEvent(e: adminApi.ClassActivity) {
  const t = tr().account.admin;
  const who = e.actorEmail ?? "";
  const what = (t.classEvents as Record<string, string>)[e.type] ?? e.type;
  const target = e.targetEmail && e.type !== "renamed" ? t.eventTarget(e.targetEmail) : e.type === "renamed" && e.targetEmail ? t.eventRenamedFrom(e.targetEmail) : "";
  return t.eventLine(who, what, target);
}

const when = (iso: string | null | undefined) => (iso ? format(parseISO(iso), tr().account.admin.whenPattern, { locale: dateLocale() }) : "");

function useAdminData() {
  const users = useQuery({ queryKey: ["admin", "users"], queryFn: adminApi.listUsers, staleTime: 0 });
  const classes = useQuery({ queryKey: ["admin", "classes"], queryFn: adminApi.listClasses, staleTime: 0 });
  const codes = useQuery({ queryKey: ["admin", "codes"], queryFn: adminApi.listCodes, staleTime: 0 });
  return { users, classes, codes };
}

// ---- Accounts ----

function ResetPasswordDialog({ user, onClose }: { user: adminApi.AdminUser | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const t = useT();
  const a = t.account.admin;
  const reset = useMutation({
    mutationFn: () => adminApi.resetPassword(user!.id, password),
    onSuccess: () => {
      toast({ title: a.passwordChanged(user!.email), description: a.sessionsEnded });
      setPassword("");
      queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      onClose();
    },
  });

  return (
    <Dialog open={user !== null} onOpenChange={(open) => !open && !reset.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{a.setNewPassword}</DialogTitle>
          <DialogDescription>{a.setNewPasswordDescription(user?.email ?? "")}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
          className="space-y-4"
        >
          <Field label={a.newPassword} htmlFor="new-password" hint={a.atLeast8}>
            <div className="flex gap-2">
              <Input id="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete="off" required />
              <Button type="button" variant="outline" onClick={() => setPassword(generatePassword())}>
                {a.generate}
              </Button>
            </div>
          </Field>
          <InlineError>{reset.error ? getErrorMessage(reset.error, a.couldNotChangePassword) : null}</InlineError>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={reset.isPending}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={reset.isPending || password.length < 8}>
              {reset.isPending ? t.common.saving : a.setPassword}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type AccountAction = { kind: "disable" | "enable" | "allow" | "disallow"; user: adminApi.AdminUser };

function useAccountActions() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [pending, setPending] = useState<AccountAction | null>(null);
  const [resetFor, setResetFor] = useState<adminApi.AdminUser | null>(null);
  const a = useT().account.admin;
  const run = useMutation({
    mutationFn: async ({ kind, user }: AccountAction) => {
      if (kind === "disable" || kind === "enable") await adminApi.setDisabled(user.id, kind === "disable");
      else await adminApi.setCanCreateClasses(user.id, kind === "allow");
    },
    onSuccess: (_d, { kind, user }) => {
      setPending(null);
      const titles = {
        disable: a.toastDisabled(user.email),
        enable: a.toastEnabled(user.email),
        allow: a.toastAllowed(user.email),
        disallow: a.toastDisallowed(user.email),
      };
      toast({ title: titles[kind] });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (err) => toast({ title: a.couldNotChangeAccount, description: getErrorMessage(err), variant: "destructive" }),
  });

  const confirmText: Record<AccountAction["kind"], { title: (email: string) => string; body: string; label: string; destructive: boolean }> = {
    disable: { ...a.confirm.disable, destructive: true },
    enable: { ...a.confirm.enable, destructive: false },
    allow: { ...a.confirm.allow, destructive: false },
    disallow: { ...a.confirm.disallow, destructive: true },
  };

  const dialogs = (
    <>
      <ResetPasswordDialog user={resetFor} onClose={() => setResetFor(null)} />
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={pending ? confirmText[pending.kind].title(pending.user.email) : ""}
        description={pending ? confirmText[pending.kind].body : ""}
        confirmLabel={pending ? confirmText[pending.kind].label : ""}
        destructive={pending ? confirmText[pending.kind].destructive : false}
        onConfirm={() => pending && run.mutate(pending)}
        isLoading={run.isPending}
      />
    </>
  );

  const menu = (u: adminApi.AdminUser) => (
    <MoreMenu
      label={a.actionsFor(u.email)}
      items={[
        { label: a.resetPassword, onSelect: () => setResetFor(u) },
        { label: u.canCreateClasses ? a.stopCreatingClasses : a.allowCreatingClasses, onSelect: () => setPending({ kind: u.canCreateClasses ? "disallow" : "allow", user: u }) },
        u.disabled
          ? { label: a.enableAccount, onSelect: () => setPending({ kind: "enable", user: u }) }
          : { label: a.disableAccount, onSelect: () => setPending({ kind: "disable", user: u }), destructive: true },
      ]}
    />
  );

  return { dialogs, menu, ask: setPending };
}

function AccountsTab({ users, classes }: { users: adminApi.AdminUser[]; classes: adminApi.AdminClass[] }) {
  const { user: me } = useAuth();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "classes" | "disabled">("all");
  const actions = useAccountActions();
  const a = useT().account.admin;
  const classNames = new Map(classes.map((c) => [c.id, c.name]));
  const needle = query.trim().toLowerCase();
  const shown = users
    .filter((u) => !needle || u.email.toLowerCase().includes(needle) || (u.name ?? "").toLowerCase().includes(needle))
    .filter((u) => (filter === "classes" ? u.canCreateClasses : filter === "disabled" ? u.disabled : true));

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-faint" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={a.searchPlaceholder} aria-label={a.searchLabel} className="pl-9" />
        </div>
        <Segmented
          label={a.show}
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: a.allCount(users.length) },
            { value: "classes", label: a.canCreateClassesFilter },
            { value: "disabled", label: a.disabled },
          ]}
        />
      </div>
      {shown.length === 0 ? (
        <p className="py-6 text-sm text-fg-faint">{a.noMatch}</p>
      ) : (
        <ul className="mt-4 divide-y divide-rule border-y border-rule">
          {shown.map((u) => {
            const isMe = u.id === me?.id;
            const locked = isMe || u.role === "superadmin";
            return (
              <li key={u.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-fg">
                    {u.email}
                    {u.name && <span className="text-fg-muted"> · {u.name}</span>}
                  </p>
                  <p className="mt-0.5 truncate text-meta text-fg-faint">
                    {isMe ? a.you : u.role === "superadmin" ? a.superadmin : u.disabled ? <span className="text-bad">{a.disabled}</span> : a.active}
                    {u.canCreateClasses && u.role !== "superadmin" && a.canCreateClasses}
                    {u.createdAt && a.joined(format(new Date(u.createdAt), a.datePattern, { locale: dateLocale() }))}
                    {u.signedUpThroughClass
                      ? a.viaClass(classNames.get(u.signedUpThroughClass) ?? a.deletedClass)
                      : u.referralCodeId
                        ? a.viaCode(u.referralCodeId.slice(0, 4))
                        : ""}
                  </p>
                </div>
                {!locked && actions.menu(u)}
              </li>
            );
          })}
        </ul>
      )}
      {actions.dialogs}
    </div>
  );
}

// ---- Classes ----

function ClassDetail({ cls }: { cls: adminApi.AdminClass }) {
  const { data, isLoading } = useQuery({ queryKey: ["admin", "classes", cls.id], queryFn: () => adminApi.classDetail(cls.id), staleTime: 0 });
  const a = useT().account.admin;
  if (isLoading || !data) return <Skeleton className="my-3 h-20 w-full" />;
  return (
    <div className="grid gap-6 pb-4 pt-1 sm:grid-cols-2">
      <div>
        <p className="group-label border-b border-rule pb-1.5">{a.people}</p>
        <ul className="max-h-60 divide-y divide-rule overflow-y-auto">
          {data.members.map((m) => (
            <li key={m.userId} className="flex justify-between gap-3 py-1.5 text-[0.8125rem]">
              <span className="min-w-0 truncate text-fg">
                {m.email}
                {m.role === "admin" && <span className="text-fg-faint">{a.adminSuffix}</span>}
              </span>
              <span className="shrink-0 text-meta text-fg-faint">
                {m.via === "signup" ? a.newAccountPrefix : ""}
                {when(m.joinedAt)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="group-label border-b border-rule pb-1.5">{a.whatHappened}</p>
        <ul className="max-h-60 divide-y divide-rule overflow-y-auto">
          {data.activity.map((e) => (
            <li key={e.id} className="flex justify-between gap-3 py-1.5 text-[0.8125rem]">
              <span className="min-w-0 text-fg-muted">{describeClassEvent(e)}</span>
              <span className="shrink-0 text-meta text-fg-faint tabular">{when(e.at)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ClassesTab({ classes, users }: { classes: adminApi.AdminClass[]; users: adminApi.AdminUser[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [suspendFor, setSuspendFor] = useState<adminApi.AdminClass | null>(null);
  const [reason, setReason] = useState("");
  const [deleteFor, setDeleteFor] = useState<adminApi.AdminClass | null>(null);
  const accountActions = useAccountActions();
  const usersById = new Map(users.map((u) => [u.id, u]));
  const t = useT();
  const a = t.account.admin;

  const suspend = useMutation({
    mutationFn: ({ cls, suspended }: { cls: adminApi.AdminClass; suspended: boolean }) => adminApi.suspendClass(cls.id, suspended, reason.trim()),
    onSuccess: (_d, { cls, suspended }) => {
      setSuspendFor(null);
      setReason("");
      toast({ title: suspended ? a.suspendedToast(cls.name) : a.activeAgainToast(cls.name) });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (err) => toast({ title: a.didNotWork, description: getErrorMessage(err), variant: "destructive" }),
  });
  const del = useMutation({
    mutationFn: (cls: adminApi.AdminClass) => adminApi.deleteClass(cls.id),
    onSuccess: (_d, cls) => {
      setDeleteFor(null);
      toast({ title: a.deletedToast(cls.name) });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });

  if (classes.length === 0) {
    return <EmptyState title={a.noClassesTitle} description={a.noClassesDescription} />;
  }

  return (
    <div>
      <p className="text-[0.8125rem] text-fg-muted">
        {a.classesIntro}
      </p>
      <ul className="mt-4 divide-y divide-rule border-y border-rule">
        {classes.map((c) => {
          const admin = usersById.get(c.admin.id);
          const expanded = open === c.id;
          return (
            <li key={c.id}>
              <div className="flex items-center gap-2 py-2.5">
                <button type="button" onClick={() => setOpen(expanded ? null : c.id)} aria-expanded={expanded} className="flex min-w-0 flex-1 items-start gap-2 text-left">
                  <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-fg-faint transition-transform", !expanded && "-rotate-90")} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-fg">
                      {c.name}
                      {c.suspended && <span className="ml-2 text-meta font-normal text-bad">{a.suspended}</span>}
                    </span>
                    <span className="block truncate text-meta text-fg-muted">
                      {a.classMeta(c.admin.email, c.memberCount, c.maxMembers, c.inviteSignups, c.maxInviteSignups)}
                      {!c.inviteEnabled && a.linkOff}
                      {a.thisWeek(c.week.signups + c.week.joins, c.week.removed)}
                    </span>
                    {c.flags.length > 0 && (
                      <span className="mt-0.5 flex items-center gap-1 text-meta text-warn">
                        <TriangleAlert className="size-3.5 shrink-0" /> {c.flags.join(" · ")}
                      </span>
                    )}
                  </span>
                </button>
                <MoreMenu
                  label={a.actionsFor(c.name)}
                  items={[
                    c.suspended
                      ? { label: a.liftSuspension, onSelect: () => suspend.mutate({ cls: c, suspended: false }) }
                      : { label: a.suspendClass, onSelect: () => setSuspendFor(c) },
                    admin && admin.canCreateClasses && { label: a.stopAdminCreating, onSelect: () => accountActions.ask({ kind: "disallow", user: admin }) },
                    admin && !admin.disabled && admin.role !== "superadmin" && { label: a.disableAdmin, onSelect: () => accountActions.ask({ kind: "disable", user: admin }), destructive: true },
                    { label: a.deleteClass, onSelect: () => setDeleteFor(c), destructive: true },
                  ]}
                />
              </div>
              {expanded && <ClassDetail cls={c} />}
            </li>
          );
        })}
      </ul>

      <Dialog open={suspendFor !== null} onOpenChange={(o) => !o && setSuspendFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{a.suspendTitle(suspendFor?.name ?? "")}</DialogTitle>
            <DialogDescription>
              {a.suspendDescription}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (suspendFor) suspend.mutate({ cls: suspendFor, suspended: true });
            }}
            className="space-y-4"
          >
            <Field label={a.reasonLabel} htmlFor="suspend-reason" hint={a.reasonHint}>
              <Input id="suspend-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setSuspendFor(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variant="destructive" disabled={suspend.isPending}>
                {suspend.isPending ? a.suspending : a.suspend}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleteFor !== null}
        onOpenChange={(o) => !o && setDeleteFor(null)}
        title={a.deleteTitle(deleteFor?.name ?? null)}
        description={a.deleteDescription}
        confirmLabel={a.deleteClass}
        isLoading={del.isPending}
        onConfirm={() => deleteFor && del.mutate(deleteFor)}
      />
      {accountActions.dialogs}
    </div>
  );
}

// ---- Codes ----

function CodesTab({ codes }: { codes: adminApi.ReferralCode[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [maxUses, setMaxUses] = useState("1");
  const [expires, setExpires] = useState("");
  const [note, setNote] = useState("");
  const [created, setCreated] = useState<adminApi.ReferralCode | null>(null);
  const [toRevoke, setToRevoke] = useState<adminApi.ReferralCode | null>(null);
  const [showAll, setShowAll] = useState(false);
  const t = useT();
  const a = t.account.admin;

  const create = useMutation({
    mutationFn: () =>
      adminApi.createCode({
        maxUses: Number(maxUses),
        ...(expires ? { expiresAt: new Date(`${expires}T23:59:59`).toISOString() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (code) => {
      setCreated(code);
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
  const revoke = useMutation({
    mutationFn: (code: string) => adminApi.revokeCode(code),
    onSuccess: () => {
      setToRevoke(null);
      queryClient.invalidateQueries({ queryKey: ["admin", "codes"] });
    },
    onError: (err) => toast({ title: a.couldNotRevoke, description: getErrorMessage(err), variant: "destructive" }),
  });

  const shown = showAll ? codes : codes.filter((c) => c.status === "active");

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setCreated(null);
          create.mutate();
        }}
        className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[5rem_10rem_minmax(0,1fr)_auto] sm:items-end"
      >
        <Field label={a.uses} htmlFor="code-uses">
          <Input id="code-uses" type="number" min={1} max={100} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} required />
        </Field>
        <Field label={a.expires} htmlFor="code-expires">
          <Input id="code-expires" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </Field>
        <Field label={a.noteLabel} htmlFor="code-note" className="col-span-2 sm:col-span-1">
          <Input id="code-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} placeholder={a.notePlaceholder} />
        </Field>
        <Button type="submit" disabled={create.isPending} className="col-span-2 sm:col-span-1">
          {create.isPending ? t.common.creating : a.createCode}
        </Button>
      </form>
      <InlineError className="mt-3">{create.error ? getErrorMessage(create.error, a.couldNotCreateCode) : null}</InlineError>
      {created && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-accent/40 px-4 py-2.5">
          <span className="text-sm text-fg-muted">{a.newCode}</span>
          <code className="font-mono text-base tracking-wider text-fg tabular">{created.display}</code>
          <Button variant="ghost" size="sm" onClick={() => void navigator.clipboard?.writeText(created.display)}>
            {t.common.copy}
          </Button>
        </div>
      )}

      <div className="mt-6 flex items-center justify-between">
        <p className="text-[0.8125rem] text-fg-muted">{showAll ? a.allCodes(codes.length) : a.activeCount(shown.length)}</p>
        <Button variant="link" size="sm" onClick={() => setShowAll((v) => !v)}>
          {showAll ? a.onlyActive : a.showAll}
        </Button>
      </div>
      {shown.length === 0 ? (
        <p className="py-4 text-sm text-fg-faint">{a.noCodes(showAll)}</p>
      ) : (
        <ul className="mt-1 divide-y divide-rule border-y border-rule">
          {shown.map((c) => (
            <li key={c.code} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="font-mono text-sm tracking-wider text-fg">{c.display}</p>
                <p className="mt-0.5 text-meta text-fg-muted">
                  {a.codeStatus[c.status]}
                  {a.usedOf(c.uses, c.maxUses)}
                  {c.expiresAt && a.expiresOn(format(parseISO(c.expiresAt), a.datePattern, { locale: dateLocale() }))}
                  {c.note && ` · ${c.note}`}
                </p>
                {c.redemptions.length > 0 && <p className="mt-0.5 truncate text-meta text-fg-faint">{a.usedBy(c.redemptions.map((r) => r.email).join(", "))}</p>}
              </div>
              {c.status === "active" && (
                <Button variant="ghost" size="sm" onClick={() => setToRevoke(c)}>
                  {a.revoke}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={toRevoke !== null}
        onOpenChange={(open) => !open && setToRevoke(null)}
        title={a.revokeTitle(toRevoke?.display ?? null)}
        description={a.revokeDescription}
        confirmLabel={a.revokeCode}
        onConfirm={() => toRevoke && revoke.mutate(toRevoke.code)}
        isLoading={revoke.isPending}
      />
    </div>
  );
}

// ---- Activity ----

function ActivityTab() {
  const audit = useQuery({ queryKey: ["admin", "audit"], queryFn: adminApi.listAudit, staleTime: 0 });
  const classEvents = useQuery({ queryKey: ["admin", "class-activity"], queryFn: adminApi.listClassActivity, staleTime: 0 });
  const [filter, setFilter] = useState<"all" | "classes" | "admin">("all");
  const a = useT().account.admin;
  const rows = [
    ...(filter !== "classes" ? (audit.data ?? []).map((entry) => ({ id: `a-${entry.id}`, at: entry.at, text: (a.auditActions as Record<string, string>)[entry.action] ?? entry.action, where: a.you })) : []),
    ...(filter !== "admin" ? (classEvents.data ?? []).map((e) => ({ id: `c-${e.id}`, at: e.at, text: describeClassEvent(e), where: e.className })) : []),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 150);

  return (
    <div>
      <Segmented
        label={a.show}
        size="sm"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: a.everything },
          { value: "classes", label: a.classes },
          { value: "admin", label: a.yourActions },
        ]}
      />
      {audit.isPending || classEvents.isPending ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : rows.length === 0 ? (
        <p className="py-6 text-sm text-fg-faint">{a.nothingYet}</p>
      ) : (
        <ul className="mt-4 divide-y divide-rule border-y border-rule">
          {rows.map((r) => (
            <li key={r.id} className="flex items-baseline gap-3 py-2 text-[0.8125rem]">
              <span className="w-24 shrink-0 text-meta text-fg-faint tabular">{when(r.at)}</span>
              <span className="min-w-0 flex-1 text-fg">{r.text}</span>
              <span className="hidden max-w-40 shrink-0 truncate text-meta text-fg-faint sm:block">{r.where}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- Overview ----

function OverviewTab({ users, classes, codes, go }: { users: adminApi.AdminUser[]; classes: adminApi.AdminClass[]; codes: adminApi.ReferralCode[]; go: (tab: Tab) => void }) {
  const a = useT().account.admin;
  const flagged = classes.filter((c) => c.flags.length > 0);
  const disabledAdmins = classes.filter((c) => users.find((u) => u.id === c.admin.id)?.disabled && !c.suspended);
  const [weekAgo] = useState(() => Date.now() - 7 * 24 * 60 * 60 * 1000);
  const newThisWeek = users.filter((u) => u.createdAt && new Date(u.createdAt).getTime() > weekAgo);
  const attention: { text: ReactNode; tab: Tab }[] = [
    ...flagged.map((c) => ({ text: <><span className="font-medium">{c.name}</span>: {c.flags.join(", ")}</>, tab: "classes" as Tab })),
    ...disabledAdmins.filter((c) => !flagged.includes(c)).map((c) => ({ text: <><span className="font-medium">{c.name}</span>{a.disabledAdminActive}</>, tab: "classes" as Tab })),
  ];

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <Figure label={a.accounts} value={users.length} detail={a.newThisWeek(newThisWeek.length)} />
        <Figure label={a.classes} value={classes.length} detail={a.peopleInThem(classes.reduce((s, c) => s + c.memberCount, 0))} />
        <Figure label={a.activeCodes} value={codes.filter((c) => c.status === "active").length} detail={a.signupsByCode(codes.reduce((s, c) => s + c.uses, 0))} />
        <Figure label={a.disabled} value={users.filter((u) => u.disabled).length} detail={a.classesSuspended(classes.filter((c) => c.suspended).length)} />
      </div>

      <section>
        <h2 className="section-title">{a.needsALook}</h2>
        {attention.length === 0 ? (
          <p className="mt-2 text-sm text-fg-muted">{a.nothingUnusual}</p>
        ) : (
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {attention.map((a, i) => (
              <li key={i}>
                <button type="button" onClick={() => go(a.tab)} className="flex w-full items-start gap-2 py-2.5 text-left text-[0.8125rem] text-fg hover:text-accent">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warn" /> <span>{a.text}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="section-title">{a.newAccountsThisWeek}</h2>
        {newThisWeek.length === 0 ? (
          <p className="mt-2 text-sm text-fg-faint">{a.none}</p>
        ) : (
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {newThisWeek
              .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
              .slice(0, 12)
              .map((u) => (
                <li key={u.id} className="flex justify-between gap-3 py-2 text-[0.8125rem]">
                  <span className="min-w-0 truncate text-fg">{u.email}</span>
                  <span className="shrink-0 text-meta text-fg-faint">
                    {u.signedUpThroughClass ? a.via(classes.find((c) => c.id === u.signedUpThroughClass)?.name ?? null) : a.byCode} ·{" "}
                    {u.createdAt ? formatDistanceToNow(new Date(u.createdAt), { addSuffix: true, locale: dateLocale() }) : ""}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function AdminPage() {
  const { user, isLoading } = useAuth();
  const [params, setParams] = useSearchParams();
  const { users, classes, codes } = useAdminData();
  const a = useT().account.admin;
  const sec = useT().account.security;
  const { data: alerts } = useAdminAlerts();
  const unseen = (alerts?.events ?? 0) + (alerts?.errors ?? 0);
  if (isLoading) return null;
  if (user?.role !== "superadmin") return <Navigate to="/settings" replace />;

  const tabs: Tab[] = ["overview", "security", "accounts", "classes", "codes", "activity"];
  const tab = (tabs.includes(params.get("tab") as Tab) ? params.get("tab") : "overview") as Tab;
  const go = (t: Tab) => setParams({ tab: t }, { replace: true });
  const flagged = (classes.data ?? []).filter((c) => c.flags.length > 0).length;
  const loading = users.isPending || classes.isPending || codes.isPending;
  const failed = users.isError || classes.isError || codes.isError;

  return (
    <Page width="wide">
      <PageHeader title={a.title} description={a.description} />
      <Tabs value={tab} onValueChange={(v) => go(v as Tab)}>
        <TabsList className="overflow-x-auto">
          <TabsTrigger value="overview">
            {a.overview}{flagged > 0 && <span className="ml-1.5 rounded-sm bg-warn/15 px-1.5 text-meta text-warn">{flagged}</span>}
          </TabsTrigger>
          <TabsTrigger value="security">
            {sec.tab}
            {unseen > 0 && <span className="ml-1.5 rounded-sm bg-bad/15 px-1.5 text-meta text-bad">{unseen}</span>}
          </TabsTrigger>
          <TabsTrigger value="accounts">{a.accounts}</TabsTrigger>
          <TabsTrigger value="classes">{a.classes}</TabsTrigger>
          <TabsTrigger value="codes">{a.codes}</TabsTrigger>
          <TabsTrigger value="activity">{a.activity}</TabsTrigger>
        </TabsList>
        {failed && <InlineError className="mt-4">{a.couldNotLoad}</InlineError>}
        {loading ? (
          <Skeleton className="mt-6 h-40 w-full" />
        ) : (
          <>
            <TabsContent value="overview">
              <OverviewTab users={users.data ?? []} classes={classes.data ?? []} codes={codes.data ?? []} go={go} />
            </TabsContent>
            <TabsContent value="security">{tab === "security" && <SecurityTab />}</TabsContent>
            <TabsContent value="accounts">
              <AccountsTab users={users.data ?? []} classes={classes.data ?? []} />
            </TabsContent>
            <TabsContent value="classes">
              <ClassesTab classes={classes.data ?? []} users={users.data ?? []} />
            </TabsContent>
            <TabsContent value="codes">
              <CodesTab codes={codes.data ?? []} />
            </TabsContent>
            <TabsContent value="activity">
              <ActivityTab />
            </TabsContent>
          </>
        )}
      </Tabs>
    </Page>
  );
}
