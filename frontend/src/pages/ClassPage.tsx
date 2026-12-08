import { format, parseISO } from "date-fns";
import { Check, ClipboardPen, Copy, Crown, Link2, NotebookText, RefreshCw } from "lucide-react";
import { useState } from "react";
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
import { useClass, useClassAction, useClassNotes, useClassTests } from "@/hooks/useClassGroups";
import { useToast } from "@/hooks/useToast";
import type { ClassDetail, ClassMember } from "@/types";

type Tab = "notes" | "tests" | "people";

function NotesTab({ classId }: { classId: string }) {
  const { data, isLoading } = useClassNotes(classId);
  if (isLoading) return <Skeleton className="h-24 w-full" />;
  if (!data?.length) {
    return (
      <EmptyState
        title="No notes shared with the class yet"
        description="Open one of your notes, choose Share, then Share with a class. Everyone in the class can then read it (or edit it, if you allow)."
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
                {n.mine ? "Yours" : (n.owner.name ?? n.owner.email ?? "A classmate")} · {format(parseISO(n.date), "d MMM yyyy")}
              </span>
            </span>
            <span className="shrink-0 text-meta text-fg-faint">{n.role === "editor" || n.role === "owner" ? "Can edit" : "View only"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TestsTab({ classId }: { classId: string }) {
  const { data, isLoading } = useClassTests(classId);
  if (isLoading) return <Skeleton className="h-24 w-full" />;
  if (!data?.length) {
    return (
      <EmptyState
        title="No class tests yet"
        description="Make a test from notes and choose to share it with the class, or open one of your tests and share it. Everyone takes it on their own, and only they see their results."
        action={
          <Button variant="outline" asChild>
            <Link to="/tests/new">
              <ClipboardPen /> Make a test
            </Link>
          </Button>
        }
      />
    );
  }
  return (
    <>
      <p className="mb-2 text-meta text-fg-faint">Your results are yours only: nobody else in the class sees them.</p>
      <ul className="divide-y divide-rule">
        {data.map((t) => (
          <li key={t.id}>
            <Link to={t.openAttemptId ? `/tests/attempts/${t.openAttemptId}` : `/tests/${t.id}`} className="group flex items-baseline justify-between gap-4 py-3 transition-opacity active:opacity-60">
              <span className="min-w-0">
                <span className="block truncate text-[0.9375rem] font-medium text-fg group-hover:text-accent">{t.title || "Test"}</span>
                <span className="mt-0.5 block truncate text-meta text-fg-muted">
                  {t.mine ? "Yours" : t.authorName} · {t.questionCount} questions · {t.estimatedMinutes} min
                </span>
              </span>
              <span className="shrink-0 text-meta tabular text-fg-muted">
                {t.openAttemptId ? "In progress" : t.bestPercent !== null ? `Best ${Math.round(t.bestPercent)}%` : "Not taken"}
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
      toast({ title: "Copy this link", description: api.inviteUrl(cls.invite.code) });
    }
  }

  function confirmed() {
    if (!confirm) return;
    const action = confirm.kind === "remove" ? remove : makeAdmin;
    action.mutate(confirm.member.userId, {
      onSuccess: () => {
        toast({ title: confirm.kind === "remove" ? `${confirm.member.email} was removed` : `${confirm.member.email} is the class admin now` });
        setConfirm(null);
      },
      onError: (err) => toast({ title: "That didn't work", description: getErrorMessage(err), variant: "destructive" }),
    });
  }

  const full = cls.memberCount >= cls.maxMembers;

  return (
    <div className="space-y-8">
      {isAdmin && cls.invite && (
        <section>
          <h2 className="section-title">Invite link</h2>
          <p className="mt-1 text-[0.8125rem] text-fg-muted">
            Send it to your classmates. They join with their account, or create one through the link ({cls.invite.signupsLeft} new accounts left).
            Share it only with your class.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Input readOnly value={cls.invite.enabled ? api.inviteUrl(cls.invite.code) : "The link is off"} className="min-w-0 flex-1 basis-60 text-[0.8125rem]" aria-label="Invite link" onFocus={(e) => e.target.select()} />
            <Button variant="outline" onClick={() => void copy()} disabled={!cls.invite.enabled}>
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-[0.8125rem] text-fg">
              <Checkbox checked={cls.invite.enabled} onCheckedChange={(v) => update.mutate({ inviteEnabled: v === true })} disabled={update.isPending} />
              Link is on
            </label>
            <Button variant="link" size="sm" className="text-[0.8125rem]" onClick={() => update.mutate({ resetInvite: true }, { onSuccess: () => toast({ title: "New link made", description: "The old one doesn't work anymore." }) })} disabled={update.isPending}>
              <RefreshCw className="!size-3.5" /> Make a new link
            </Button>
          </div>
          {full && <p className="mt-2 text-meta text-warn">The class is full ({cls.maxMembers} people): nobody else can join.</p>}
        </section>
      )}

      <section>
        <h2 className="section-title">
          People <span className="font-normal text-fg-faint">{cls.memberCount} of {cls.maxMembers}</span>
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
                  {m.userId === user?.id && <span className="text-fg-faint"> (you)</span>}
                </span>
                {m.name && <span className="block truncate text-meta text-fg-faint">{m.email}</span>}
              </span>
              {m.role === "admin" && (
                <span className="flex shrink-0 items-center gap-1 text-meta text-fg-muted">
                  <Crown className="size-3.5" /> Admin
                </span>
              )}
              {isAdmin && m.role !== "admin" && (
                <MoreMenu
                  label={`Actions for ${m.email}`}
                  items={[
                    { label: "Make class admin", onSelect: () => setConfirm({ kind: "admin", member: m }) },
                    { label: "Remove from class", onSelect: () => setConfirm({ kind: "remove", member: m }), destructive: true },
                  ]}
                />
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-meta text-fg-faint">Everyone sees who is in the class. Nobody sees anyone else's notes, study time or results.</p>
      </section>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.kind === "remove" ? `Remove ${confirm.member.email}?` : `Make ${confirm?.member.email} the class admin?`}
        description={
          confirm?.kind === "remove"
            ? "They lose access to the class's notes and tests at once. Their own notes and results stay theirs. They can join again only with the invite link."
            : "They get the invite link and can remove people. You stay in the class as a member."
        }
        confirmLabel={confirm?.kind === "remove" ? "Remove" : "Make admin"}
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
  const { data: cls, isLoading, error } = useClass(id);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"leave" | "delete" | null>(null);
  const rename = useClassAction(id, (name: string) => api.updateClass(id, { name }));
  const leave = useClassAction(id, () => api.leaveClass(id));
  const del = useClassAction(id, () => api.deleteClass(id));

  if (isLoading) {
    return (
      <Page>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="mt-10 h-24 w-full" />
      </Page>
    );
  }
  if (error || !cls) return <Navigate to="/my-classes" replace />;

  const isAdmin = cls.role === "admin";
  const tab = (["notes", "tests", "people"].includes(params.get("tab") ?? "") ? params.get("tab") : "notes") as Tab;

  function confirmed() {
    const action = confirm === "leave" ? leave : del;
    action.mutate(undefined, {
      onSuccess: () => {
        toast({ title: confirm === "leave" ? `You left ${cls!.name}` : `${cls!.name} was deleted` });
        navigate("/my-classes", { replace: true });
      },
      onError: (err) => toast({ title: "That didn't work", description: getErrorMessage(err), variant: "destructive" }),
    });
  }

  return (
    <Page>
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
              <Input value={renaming} onChange={(e) => setRenaming(e.target.value)} maxLength={60} autoFocus aria-label="Class name" />
              <Button type="submit" disabled={rename.isPending}>
                Save
              </Button>
              <Button type="button" variant="ghost" onClick={() => setRenaming(null)}>
                Cancel
              </Button>
            </form>
          ) : (
            <h1 className="page-title">{cls.name}</h1>
          )
        }
        description={`${cls.memberCount} ${cls.memberCount === 1 ? "person" : "people"}${isAdmin ? " · you're the admin" : ""}`}
        menu={
          <MoreMenu
            items={[
              isAdmin && { label: "Rename", onSelect: () => setRenaming(cls.name) },
              !isAdmin && { label: "Leave class", onSelect: () => setConfirm("leave"), destructive: true },
              isAdmin && { label: "Delete class", onSelect: () => setConfirm("delete"), destructive: true },
            ]}
          />
        }
      />

      {cls.suspended && (
        <p className="mb-6 border-l-2 border-bad pl-3 text-[0.8125rem] text-fg-muted">
          This class is suspended by the site's admin{cls.suspendedReason ? `: ${cls.suspendedReason}` : ""}. Its notes and tests can't be opened and
          nobody can join until it is lifted.
        </p>
      )}

      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="notes">
            <NotebookText className="mr-1.5 inline size-4" /> Notes
          </TabsTrigger>
          <TabsTrigger value="tests">
            <ClipboardPen className="mr-1.5 inline size-4" /> Tests
          </TabsTrigger>
          <TabsTrigger value="people">
            <Link2 className="mr-1.5 inline size-4" /> People
          </TabsTrigger>
        </TabsList>
        <TabsContent value="notes">{!cls.suspended && <NotesTab classId={cls.id} />}</TabsContent>
        <TabsContent value="tests">{!cls.suspended && <TestsTab classId={cls.id} />}</TabsContent>
        <TabsContent value="people">
          <PeopleTab cls={cls} isAdmin={isAdmin} />
        </TabsContent>
      </Tabs>

      <InlineError className="mt-4">{rename.error ? getErrorMessage(rename.error, "Couldn't rename the class") : null}</InlineError>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === "leave" ? `Leave ${cls.name}?` : `Delete ${cls.name}?`}
        description={
          confirm === "leave"
            ? "You lose access to the class's notes and tests. Your own notes and results stay. You can join again with the invite link."
            : "Everyone leaves the class and loses access to what was shared with it. Everyone's own notes, tests and results stay theirs."
        }
        confirmLabel={confirm === "leave" ? "Leave class" : "Delete class"}
        isLoading={leave.isPending || del.isPending}
        onConfirm={confirmed}
      />
    </Page>
  );
}
