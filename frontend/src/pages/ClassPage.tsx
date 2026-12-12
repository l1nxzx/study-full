import { useT } from "@/i18n";
import { ArrowLeft, Check, Copy, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InlineError } from "@/components/shared/EmptyState";
import { MoreMenu } from "@/components/shared/MoreMenu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { forgetClass, rememberClass } from "@/lib/lastClass";
import { useClass, useClassAction, useClassQuestions, useClassShelf } from "@/hooks/useClassGroups";
import { ShelfList, ShelfSkeleton, ShelfSubject, SubjectsEditor } from "@/components/classes/ClassShelf";
import { useOwnSubject } from "@/hooks/useOwnSubject";
import { treeOrder, visibleQuestions } from "@/lib/classQuestions";
import { cn } from "@/lib/utils";
import { ClassGroupsTab } from "@/components/classes/ClassGroupsTab";
import { useToast } from "@/hooks/useToast";
import type { ClassDetail, ClassMember } from "@/types";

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
        toast({ title: confirm.kind === "remove" ? c.removed(confirm.member.name ?? confirm.member.email ?? "") : c.nowAdmin(confirm.member.name ?? confirm.member.email ?? "") });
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
                {(m.name || m.email || "?").slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-fg">
                  {m.name ?? m.email ?? c.aClassmate}
                  {m.userId === user?.id && <span className="text-fg-faint">{c.youSuffix}</span>}
                </span>
                {m.name && m.email && <span className="block truncate text-meta text-fg-faint">{m.email}</span>}
              </span>
              {m.role === "admin" && (
                <span className="shrink-0 text-meta text-fg-muted">{c.admin}</span>
              )}
              {isAdmin && m.role !== "admin" && (
                <MoreMenu
                  label={c.actionsFor(m.name ?? m.email ?? "")}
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
        title={confirm?.kind === "remove" ? c.removeTitle(confirm.member.name ?? confirm.member.email ?? "") : c.makeAdminTitle(confirm?.member.name ?? confirm?.member.email ?? "")}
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

// One class: its subjects with the notes and tests shared in each, your groups and its people at
// the side. A subject, Groups and People open in place (?s=<subject>, ?view=groups|people).
export function ClassPage() {
  const { id = "" } = useParams<{ id: string }>();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const t = useT();
  const c = t.account.classPage;
  const tt = t.account.classGroups;
  const ts = t.account.classShelf;
  const { data: cls, isLoading, error } = useClass(id);
  const { data: shelf, isLoading: shelfLoading } = useClassShelf(id);
  const own = useOwnSubject();
  // This class opens again the next time you go to Classes, until you use the back button.
  const { user } = useAuth();
  const search = params.toString();
  useEffect(() => {
    if (user && cls) rememberClass(user.id, id, search ? `?${search}` : "");
  }, [user, id, cls, search]);
  // Opening the class: what was shared until now stops being new (the marks stay for this visit).
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (shelf && seen.current !== id) {
      seen.current = id;
      void api.markClassSeen(id).catch(() => undefined);
    }
  }, [shelf, id]);
  const [editingSubjects, setEditingSubjects] = useState(false);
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
  const view = params.get("view") === "groups" ? "groups" : params.get("view") === "people" ? "people" : params.get("s") ? "subject" : "home";
  const subjectId = params.get("s") ?? "";
  const classSubject = shelf?.subjects.find((x) => x.id === subjectId);
  const open = (next: Record<string, string>) => setParams(next);

  function back() {
    if (view !== "home") return setParams({});
    if (user) forgetClass(user.id);
    navigate("/my-classes");
  }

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

  const heading =
    view === "groups"
      ? tt.tab
      : view === "people"
        ? c.people
        : view === "subject"
          ? subjectId === "other"
            ? ts.other
            : classSubject
              ? (own(classSubject)?.name ?? classSubject.name)
              : ""
          : cls.name;
  const unansweredDot = groups && (groups.unanswered.length > 0 || (isAdmin && (groups.unansweredMembers ?? 0) > 0));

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
              <Button variant="ghost" size="icon-sm" className="-ml-2 shrink-0" onClick={back} aria-label={view === "home" ? c.allClasses : cls.name} title={view === "home" ? c.allClasses : cls.name}>
                <ArrowLeft />
              </Button>
              <h1 className="page-title min-w-0 truncate">{heading}</h1>
            </div>
          )
        }
        description={view === "home" ? `${c.memberCount(cls.memberCount)}${isAdmin ? c.youAdmin : ""}` : cls.name}
        menu={
          view === "home" ? (
            <MoreMenu
              items={[
                isAdmin && { label: t.common.rename, onSelect: () => setRenaming(cls.name) },
                !isAdmin && { label: c.leaveClass, onSelect: () => setConfirm("leave"), destructive: true },
                isAdmin && { label: c.deleteClass, onSelect: () => setConfirm("delete"), destructive: true },
              ]}
            />
          ) : undefined
        }
      />

      {cls.suspended && (
        <p className="mb-6 border-l-2 border-bad pl-3 text-[0.8125rem] text-fg-muted">
          {c.suspended(cls.suspendedReason ?? null)}
        </p>
      )}

      {groups && groups.unanswered.length > 0 && view !== "groups" && !cls.suspended && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border border-rule bg-tint/40 px-4 py-2.5">
          <p className="text-[0.8125rem] text-fg">{tt.banner(cls.name)}</p>
          <Button size="sm" onClick={() => open({ view: "groups" })}>
            {tt.bannerAction}
          </Button>
        </div>
      )}

      {view === "groups" && !cls.suspended && <ClassGroupsTab classId={cls.id} isAdmin={isAdmin} />}
      {view === "people" && <PeopleTab cls={cls} isAdmin={isAdmin} />}
      {view === "subject" && !cls.suspended && (shelf ? <ShelfSubject classId={cls.id} shelf={shelf} subjectId={subjectId} isAdmin={isAdmin} /> : <ShelfSkeleton />)}

      {view === "home" && (
        <div className="grid grid-cols-1 gap-x-14 gap-y-12 @4xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0">
            {cls.suspended ? null : shelfLoading || !shelf ? (
              <ShelfSkeleton />
            ) : editingSubjects ? (
              <SubjectsEditor classId={cls.id} shelf={shelf} onDone={() => setEditingSubjects(false)} />
            ) : (
              <ShelfList shelf={shelf} isAdmin={isAdmin} onEdit={() => setEditingSubjects(true)} onOpen={(s) => open({ s })} />
            )}
          </div>

          <aside className="space-y-10">
            {groups && groups.questions.length > 0 && (
              <section>
                <div className="flex items-end justify-between border-b border-rule pb-1">
                  <h2 className="group-label flex items-center gap-1.5 pb-1">
                    {tt.yourGroups}
                    {unansweredDot && <span aria-hidden className="inline-block size-1.5 rounded-full bg-warn" />}
                  </h2>
                  <Button variant="ghost" size="sm" className="-mr-2.5" onClick={() => open({ view: "groups" })}>
                    {ts.allGroups}
                  </Button>
                </div>
                <ul className="divide-y divide-rule">
                  {visibleQuestions(treeOrder(groups.questions), groups.myAnswers).map((q) => {
                    const a = q.answers.find((x) => x.id === groups.myAnswers[q.id]);
                    return (
                      <li key={q.id} className="flex items-baseline justify-between gap-3 py-2 text-[0.8125rem]">
                        <span className="truncate text-fg-muted">{q.label}</span>
                        <span className={cn("shrink-0", a ? "text-fg" : "text-fg-faint")}>{a?.label ?? tt.notPicked}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {isAdmin && groups && groups.questions.length === 0 && (
              <section>
                <h2 className="group-label border-b border-rule pb-2">{tt.tab}</h2>
                <Button variant="link" size="sm" className="mt-1 h-auto px-0 text-[0.8125rem]" onClick={() => open({ view: "groups" })}>
                  {ts.setUpGroups}
                </Button>
              </section>
            )}

            <section>
              <div className="flex items-end justify-between border-b border-rule pb-1">
                <h2 className="group-label pb-1">
                  {c.people} <span className="font-normal text-fg-faint">{c.peopleCount(cls.memberCount, cls.maxMembers)}</span>
                </h2>
                <Button variant="ghost" size="sm" className="-mr-2.5" onClick={() => open({ view: "people" })}>
                  {isAdmin ? ts.managePeople : ts.allPeople}
                </Button>
              </div>
              <p className="py-2 text-[0.8125rem] leading-relaxed text-fg-muted">{cls.members.map((m) => m.name ?? m.email?.split("@")[0] ?? c.aClassmate).join(", ")}</p>
            </section>
          </aside>
        </div>
      )}

      <InlineError className="mt-4">{rename.error ? getErrorMessage(rename.error, c.couldNotRename) : null}</InlineError>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === "leave" ? c.leaveTitle(cls.name) : c.deleteTitle(cls.name)}
        description={confirm === "leave" ? c.leaveDescription : c.deleteDescription}
        confirmLabel={confirm === "leave" ? c.leaveClass : c.deleteClass}
        isLoading={leave.isPending || del.isPending}
        onConfirm={confirmed}
      />
    </Page>
  );
}
