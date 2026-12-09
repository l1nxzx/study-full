import { format, parseISO } from "date-fns";
import { dateLocale, useT } from "@/i18n";
import { ArrowLeft, Check, ClipboardPen, Copy, Crown, Link2, NotebookText, RefreshCw, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { MoreMenu } from "@/components/shared/MoreMenu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { forgetClass, rememberClass } from "@/lib/lastClass";
import { useClass, useClassAction, useClassNotes, useClassTests, useClassQuestions } from "@/hooks/useClassGroups";
import { ClassGroupsTab } from "@/components/classes/ClassGroupsTab";
import { useToast } from "@/hooks/useToast";
import type { ClassDetail, ClassMember } from "@/types";

type Tab = "notes" | "tests" | "groups" | "people";

function NotesTab({ classId }: { classId: string }) {
  const { data, isLoading } = useClassNotes(classId);
  const c = useT().account.classPage;
  if (isLoading) return <Skeleton className="h-24 w-full" />;
  if (!data?.length) {
    return (
      <EmptyState
        title={c.noNotesTitle}
        description={c.noNotesDescription}
      />
    );
  }
  return (
    <ul className="divide-y divide-rule">
      {data.map((n) => (
        <li key={n.id}>
          <Link to={n.mine ? `/notes/${n.id}` : `/shared/${n.token}`} className="group flex items-baseline justify-between gap-4 py-3 transition-opacity active:opacity-60">
            <span className="min-w-0">
              <span className="block truncate font-serif text-[1.0625rem] font-medium text-fg group-hover:text-accent">{n.title}</span>
              <span className="mt-0.5 block truncate text-meta text-fg-muted">
                {n.mine ? c.yours : (n.owner.name ?? n.owner.email ?? c.aClassmate)} · {format(parseISO(n.date), c.datePattern, { locale: dateLocale() })}
                {n.group && <span className="text-accent"> · {n.group}</span>}
              </span>
            </span>
            <span className="shrink-0 text-meta text-fg-faint">{n.role === "editor" || n.role === "owner" ? c.canEdit : c.viewOnly}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TestsTab({ classId }: { classId: string }) {
  const { data, isLoading } = useClassTests(classId);
  const c = useT().account.classPage;
  if (isLoading) return <Skeleton className="h-24 w-full" />;
  if (!data?.length) {
    return (
      <EmptyState
        title={c.noTestsTitle}
        description={c.noTestsDescription}
        action={
          <Button variant="outline" asChild>
            <Link to="/tests/new">
              <ClipboardPen /> {c.makeTest}
            </Link>
          </Button>
        }
      />
    );
  }
  return (
    <>
      <p className="mb-2 text-meta text-fg-faint">{c.resultsPrivate}</p>
      <ul className="divide-y divide-rule">
        {data.map((t) => (
          <li key={t.id}>
            <Link to={t.openAttemptId ? `/tests/attempts/${t.openAttemptId}` : `/tests/${t.id}`} className="group flex items-baseline justify-between gap-4 py-3 transition-opacity active:opacity-60">
              <span className="min-w-0">
                <span className="block truncate text-[0.9375rem] font-medium text-fg group-hover:text-accent">{t.title || c.testFallback}</span>
                <span className="mt-0.5 block truncate text-meta text-fg-muted">
                  {c.testMeta(t.mine ? c.yours : t.authorName, t.questionCount, t.estimatedMinutes)}
                  {t.group && <span className="text-accent"> · {t.group}</span>}
                </span>
              </span>
              <span className="shrink-0 text-meta tabular text-fg-muted">
                {t.openAttemptId ? c.inProgress : t.bestPercent !== null ? c.best(Math.round(t.bestPercent)) : c.notTaken}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function PeopleTab({ cls, isAdmin }: { cls: ClassDetail; isAdmin: boolean }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const t = useT();
  const c = t.account.classPage;
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: "remove" | "admin"; member: ClassMember } | null>(null);
  const update = useClassAction(cls.id, (input: { inviteEnabled?: boolean; resetInvite?: boolean }) => api.updateClass(cls.id, input));
  const remove = useClassAction(cls.id, (userId: string) => api.removeMember(cls.id, userId));
  const makeAdmin = useClassAction(cls.id, (userId: string) => api.transferAdmin(cls.id, userId));

  async function copy() {
    if (!cls.invite) return;
    try {
      await navigator.clipboard.writeText(api.inviteUrl(cls.invite.code));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: c.copyThisLink, description: api.inviteUrl(cls.invite.code) });
    }
  }

  function confirmed() {
    if (!confirm) return;
    const action = confirm.kind === "remove" ? remove : makeAdmin;
    action.mutate(confirm.member.userId, {
      onSuccess: () => {
        toast({ title: confirm.kind === "remove" ? c.removed(confirm.member.email) : c.nowAdmin(confirm.member.email) });
        setConfirm(null);
      },
      onError: (err) => toast({ title: c.didNotWork, description: getErrorMessage(err), variant: "destructive" }),
    });
  }

  const full = cls.memberCount >= cls.maxMembers;

  return (
    <div className="space-y-8">
      {isAdmin && cls.invite && (
        <section>
          <h2 className="section-title">{c.inviteLink}</h2>
          <p className="mt-1 text-[0.8125rem] text-fg-muted">
            {c.inviteDescription(cls.invite.signupsLeft)}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Input readOnly value={cls.invite.enabled ? api.inviteUrl(cls.invite.code) : c.linkOff} className="min-w-0 flex-1 basis-60 text-[0.8125rem]" aria-label={c.inviteLink} onFocus={(e) => e.target.select()} />
            <Button variant="outline" onClick={() => void copy()} disabled={!cls.invite.enabled}>
              {copied ? <Check /> : <Copy />} {copied ? t.common.copied : t.common.copy}
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-[0.8125rem] text-fg">
              <Checkbox checked={cls.invite.enabled} onCheckedChange={(v) => update.mutate({ inviteEnabled: v === true })} disabled={update.isPending} />
              {c.linkOn}
            </label>
            <Button variant="link" size="sm" className="text-[0.8125rem]" onClick={() => update.mutate({ resetInvite: true }, { onSuccess: () => toast({ title: c.newLinkMade, description: c.oldLinkDead }) })} disabled={update.isPending}>
              <RefreshCw className="!size-3.5" /> {c.makeNewLink}
            </Button>
          </div>
          {full && <p className="mt-2 text-meta text-warn">{c.full(cls.maxMembers)}</p>}
        </section>
      )}

      <section>
        <h2 className="section-title">
          {c.people} <span className="font-normal text-fg-faint">{c.peopleCount(cls.memberCount, cls.maxMembers)}</span>
        </h2>
        <ul className="mt-2 divide-y divide-rule border-y border-rule">
          {cls.members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 py-2">
              <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-tint text-meta font-medium uppercase text-fg-muted">
                {(m.name || m.email).slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-fg">
                  {m.name ?? m.email}
                  {m.userId === user?.id && <span className="text-fg-faint">{c.youSuffix}</span>}
                </span>
                {m.name && <span className="block truncate text-meta text-fg-faint">{m.email}</span>}
              </span>
              {m.role === "admin" && (
                <span className="flex shrink-0 items-center gap-1 text-meta text-fg-muted">
                  <Crown className="size-3.5" /> {c.admin}
                </span>
              )}
              {isAdmin && m.role !== "admin" && (
                <MoreMenu
                  label={c.actionsFor(m.email)}
                  items={[
                    { label: c.makeClassAdmin, onSelect: () => setConfirm({ kind: "admin", member: m }) },
                    { label: c.removeFromClass, onSelect: () => setConfirm({ kind: "remove", member: m }), destructive: true },
                  ]}
                />
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-meta text-fg-faint">{c.everyoneSees}</p>
      </section>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.kind === "remove" ? c.removeTitle(confirm.member.email) : c.makeAdminTitle(confirm?.member.email ?? "")}
        description={
          confirm?.kind === "remove"
            ? c.removeDescription
            : c.makeAdminDescription
        }
        confirmLabel={confirm?.kind === "remove" ? c.remove : c.makeAdmin}
        destructive={confirm?.kind === "remove"}
        isLoading={remove.isPending || makeAdmin.isPending}
        onConfirm={confirmed}
      />
    </div>
  );
}

// One class: its notes, its tests and its people. The admin also manages the invite link and people.
export function ClassPage() {
  const { id = "" } = useParams<{ id: string }>();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const t = useT();
  const c = t.account.classPage;
  const tt = t.account.classGroups;
  const { data: cls, isLoading, error } = useClass(id);
  // This class opens again the next time you go to Classes, until you use the back button.
  const { user } = useAuth();
  const search = params.toString();
  useEffect(() => {
    if (user && cls) rememberClass(user.id, id, search ? `?${search}` : "");
  }, [user, id, cls, search]);
  function backToList() {
    if (user) forgetClass(user.id);
    navigate("/my-classes");
  }
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"leave" | "delete" | null>(null);
  const rename = useClassAction(id, (name: string) => api.updateClass(id, { name }));
  const leave = useClassAction(id, () => api.leaveClass(id));
  const del = useClassAction(id, () => api.deleteClass(id));
  // The class's groups: a reminder to pick yours while some questions are unanswered.
  const { data: groups } = useClassQuestions(id);

  if (isLoading) {
    return (
      <Page width="wide">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="mt-10 h-24 w-full" />
      </Page>
    );
  }
  if (error || !cls) return <Navigate to="/my-classes" replace />;

  const isAdmin = cls.role === "admin";
  const tab = (["notes", "tests", "groups", "people"].includes(params.get("tab") ?? "") ? params.get("tab") : "notes") as Tab;

  function confirmed() {
    const action = confirm === "leave" ? leave : del;
    action.mutate(undefined, {
      onSuccess: () => {
        toast({ title: confirm === "leave" ? c.left(cls!.name) : c.deleted(cls!.name) });
        if (user) forgetClass(user.id);
        navigate("/my-classes", { replace: true });
      },
      onError: (err) => toast({ title: c.didNotWork, description: getErrorMessage(err), variant: "destructive" }),
    });
  }

  return (
    <Page width="wide">
      <PageHeader
        title={
          renaming !== null ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (renaming.trim()) rename.mutate(renaming.trim(), { onSuccess: () => setRenaming(null) });
              }}
              className="flex max-w-md gap-2"
            >
              <Input value={renaming} onChange={(e) => setRenaming(e.target.value)} maxLength={60} autoFocus aria-label={c.nameLabel} />
              <Button type="submit" disabled={rename.isPending}>
                {t.common.save}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setRenaming(null)}>
                {t.common.cancel}
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="icon-sm" className="-ml-2 shrink-0" onClick={backToList} aria-label={c.allClasses} title={c.allClasses}>
                <ArrowLeft />
              </Button>
              <h1 className="page-title min-w-0 truncate">{cls.name}</h1>
            </div>
          )
        }
        description={`${c.memberCount(cls.memberCount)}${isAdmin ? c.youAdmin : ""}`}
        menu={
          <MoreMenu
            items={[
              isAdmin && { label: t.common.rename, onSelect: () => setRenaming(cls.name) },
              !isAdmin && { label: c.leaveClass, onSelect: () => setConfirm("leave"), destructive: true },
              isAdmin && { label: c.deleteClass, onSelect: () => setConfirm("delete"), destructive: true },
            ]}
          />
        }
      />

      {cls.suspended && (
        <p className="mb-6 border-l-2 border-bad pl-3 text-[0.8125rem] text-fg-muted">
          {c.suspended(cls.suspendedReason ?? null)}
        </p>
      )}

      {groups && groups.unanswered.length > 0 && tab !== "groups" && !cls.suspended && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border border-rule bg-tint/40 px-4 py-2.5">
          <p className="text-[0.8125rem] text-fg">{tt.banner(cls.name)}</p>
          <Button size="sm" onClick={() => setParams({ tab: "groups" }, { replace: true })}>
            {tt.bannerAction}
          </Button>
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="notes">
            <NotebookText className="mr-1.5 inline size-4" /> {c.notes}
          </TabsTrigger>
          <TabsTrigger value="tests">
            <ClipboardPen className="mr-1.5 inline size-4" /> {c.tests}
          </TabsTrigger>
          <TabsTrigger value="groups">
            <Users className="mr-1.5 inline size-4" /> {tt.tab}
            {/* Groups you or (for the admin) others haven't picked yet. */}
            {groups && (groups.unanswered.length > 0 || (isAdmin && (groups.unansweredMembers ?? 0) > 0)) && (
              <span aria-hidden className="ml-1.5 inline-block size-1.5 rounded-full bg-warn align-middle" />
            )}
          </TabsTrigger>
          <TabsTrigger value="people">
            <Link2 className="mr-1.5 inline size-4" /> {c.people}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="notes">{!cls.suspended && <NotesTab classId={cls.id} />}</TabsContent>
        <TabsContent value="tests">{!cls.suspended && <TestsTab classId={cls.id} />}</TabsContent>
        <TabsContent value="groups">{!cls.suspended && <ClassGroupsTab classId={cls.id} isAdmin={isAdmin} />}</TabsContent>
        <TabsContent value="people">
          <PeopleTab cls={cls} isAdmin={isAdmin} />
        </TabsContent>
      </Tabs>

      <InlineError className="mt-4">{rename.error ? getErrorMessage(rename.error, c.couldNotRename) : null}</InlineError>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === "leave" ? c.leaveTitle(cls.name) : c.deleteTitle(cls.name)}
        description={
          confirm === "leave"
            ? c.leaveDescription
            : c.deleteDescription
        }
        confirmLabel={confirm === "leave" ? c.leaveClass : c.deleteClass}
        isLoading={leave.isPending || del.isPending}
        onConfirm={confirmed}
      />
    </Page>
  );
}
