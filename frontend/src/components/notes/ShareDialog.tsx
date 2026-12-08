import { formatDistanceToNow, parseISO } from "date-fns";
import { Check, ChevronDown, Globe, Link2, Lock, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { getErrorMessage } from "@/api/client";
import { shareUrl } from "@/api/sharing";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useMyClasses } from "@/hooks/useClassGroups";
import { useBlockPerson, useNoteSharing, usePublishVersion, useUpdateSharing } from "@/hooks/useSharing";
import { useToast } from "@/hooks/useToast";
import { cn } from "@/lib/utils";
import type { LinkAccess, LinkVersion, NoteSharing, ShareRole } from "@/types";

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

const ROLE_LABELS: Record<ShareRole, string> = { viewer: "Viewer", editor: "Editor" };

// A quiet select that reads as text until it is opened.
const inlineSelect = "h-8 w-auto gap-1 border-transparent bg-transparent px-2 text-[0.8125rem] hover:bg-tint sm:h-8";

function Initial({ text }: { text: string }) {
  return (
    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-tint text-meta font-medium uppercase text-fg-muted">
      {text.slice(0, 1)}
    </span>
  );
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// Sharing a note works like sharing a document: add people by email as viewers or editors, and
// choose whether anyone with the link may read it. Every change is saved as it is made. What is
// used often (people, who can open the link) is always shown; the rest is under "More settings".
export function ShareDialog({ open, onOpenChange, noteId, noteTitle }: { open: boolean; onOpenChange: (open: boolean) => void; noteId: string; noteTitle: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: sharing, isLoading, error: loadError } = useNoteSharing(noteId, open);
  const update = useUpdateSharing(noteId);
  const publish = usePublishVersion(noteId);
  const block = useBlockPerson(noteId);
  const [draft, setDraft] = useState("");
  const [newRole, setNewRole] = useState<ShareRole>("viewer");
  const [inputError, setInputError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState<string | null>(null);

  const current: NoteSharing = sharing ?? {
    token: null,
    linkAccess: "restricted",
    linkVersion: "live",
    allowCopy: true,
    blocked: [],
    classes: [],
    people: [],
    published: null,
  };
  const ownEmail = user?.email.toLowerCase() ?? "";

  // Every change sends the whole setting, with the parts not being changed as they are.
  function save(next: Partial<Pick<NoteSharing, "linkAccess" | "linkVersion" | "allowCopy" | "blocked" | "people" | "classes">>) {
    return update.mutateAsync({
      linkAccess: current.linkAccess,
      linkVersion: current.linkVersion,
      allowCopy: current.allowCopy,
      blocked: current.blocked,
      classes: current.classes,
      people: current.people,
      ...next,
    });
  }

  function failed(title: string) {
    return (err: unknown) => toast({ title, description: getErrorMessage(err), variant: "destructive" });
  }

  function addPeople(e: FormEvent) {
    e.preventDefault();
    const emails = draft
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (emails.length === 0) return;
    const invalid = emails.filter((email) => !EMAIL.test(email));
    if (invalid.length) {
      setInputError(`${invalid.join(", ")} ${invalid.length === 1 ? "isn't" : "aren't"} a valid email address.`);
      return;
    }
    if (emails.includes(ownEmail)) {
      setInputError("That's you. You already own this note.");
      return;
    }
    const blocked = emails.filter((email) => current.blocked.includes(email));
    if (blocked.length) {
      setInputError(`${blocked.join(", ")} ${blocked.length === 1 ? "is" : "are"} blocked from this note. Unblock under More settings first.`);
      setMoreOpen(true);
      return;
    }
    setInputError(null);
    const people = [...current.people.filter((p) => !emails.includes(p.email)), ...emails.map((email) => ({ email, role: newRole }))];
    void save({ people }).then(
      () => setDraft(""),
      (err) => setInputError(getErrorMessage(err, "Could not share the note"))
    );
  }

  function changeRole(email: string, value: string) {
    if (value === "block") {
      setConfirmBlock(email);
      return;
    }
    const people =
      value === "remove" ? current.people.filter((p) => p.email !== email) : current.people.map((p) => (p.email === email ? { ...p, role: value as ShareRole } : p));
    void save({ people }).catch(failed("Couldn't change access"));
  }

  // Classes you're in that the note isn't shared with yet.
  const { data: myClasses } = useMyClasses(open);
  const activeClasses = (myClasses?.classes ?? []).filter((c) => !c.suspended);
  const unsharedClasses = activeClasses.filter((c) => !current.classes.some((x) => x.classId === c.id));
  function addClass(classId: string) {
    const name = activeClasses.find((c) => c.id === classId)?.name ?? "";
    void save({ classes: [...current.classes, { classId, role: "viewer", name }] }).catch(failed("Couldn't share with the class"));
  }
  function changeClassRole(classId: string, value: string) {
    const classes =
      value === "remove" ? current.classes.filter((c) => c.classId !== classId) : current.classes.map((c) => (c.classId === classId ? { ...c, role: value as ShareRole } : c));
    void save({ classes }).catch(failed("Couldn't change the class's access"));
  }

  function blockConfirmed() {
    const email = confirmBlock;
    if (!email) return;
    block.mutate(email, {
      onSuccess: () => {
        setConfirmBlock(null);
        toast({ title: `${email} is blocked`, description: "They can no longer open this note." });
      },
      onError: failed("Couldn't block them"),
    });
  }

  function unblock(email: string) {
    void save({ blocked: current.blocked.filter((e) => e !== email) }).catch(failed("Couldn't unblock them"));
  }

  function publishCurrent() {
    publish.mutate(undefined, {
      onSuccess: (data) => toast({ title: data.published ? `Version ${data.published.version} is now at the link` : "The link shows your note as it is now" }),
      onError: failed("Couldn't update the shared version"),
    });
  }

  async function copyLink() {
    let token = current.token;
    if (!token) {
      // The link is made the first time it is needed.
      try {
        token = (await save({})).token;
      } catch (err) {
        failed("Couldn't create the link")(err);
        return;
      }
    }
    if (!token) return;
    const url = shareUrl(token);
    if (await copyText(url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast({ title: "Copy this link", description: url });
    }
  }

  const anyone = current.linkAccess === "anyone";
  const publishedMode = current.linkVersion === "published";
  const unpublished = publishedMode && current.published?.hasChanges;
  // What "More settings" holds, readable while it is closed.
  const summary = [
    publishedMode ? (current.published ? `Version ${current.published.version}` : "Published version") : "Latest version",
    current.allowCopy ? null : "No copying",
    current.blocked.length ? `${current.blocked.length} blocked` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="truncate">Share "{noteTitle}"</DialogTitle>
          <DialogDescription className="text-[0.8125rem]">Nobody gets an email: send people the link.</DialogDescription>
        </DialogHeader>

        <form onSubmit={addPeople} className="space-y-2">
          <div className="flex gap-2">
            <Input
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setInputError(null);
              }}
              type="text"
              inputMode="email"
              autoComplete="off"
              placeholder="Add people by email"
              aria-label="Add people by email"
              className="min-w-0 flex-1"
            />
            <Select value={newRole} onValueChange={(v) => setNewRole(v as ShareRole)}>
              <SelectTrigger className="w-28" aria-label="Role for the people you add">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="viewer">Viewer</SelectItem>
                <SelectItem value="editor">Editor</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {draft.trim() && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-meta text-fg-faint">Separate several addresses with commas.</p>
              <Button type="submit" size="sm" disabled={update.isPending}>
                Share
              </Button>
            </div>
          )}
          <InlineError>{inputError}</InlineError>
        </form>

        <section>
          <h3 className="mb-1 text-[0.8125rem] font-medium text-fg">People with access</h3>
          {isLoading ? (
            <div className="space-y-2 py-1">
              <Skeleton className="h-7 w-2/3" />
              <Skeleton className="h-7 w-1/2" />
            </div>
          ) : (
            <ul className="max-h-56 divide-y divide-rule overflow-y-auto">
              <li className="flex items-center gap-3 py-1.5">
                <Initial text={user?.name || ownEmail} />
                <p className="min-w-0 flex-1 truncate text-sm text-fg">
                  {ownEmail} <span className="text-fg-faint">(you)</span>
                </p>
                <span className="px-2 text-[0.8125rem] text-fg-faint">Owner</span>
              </li>
              {current.people.map((person) => (
                <li key={person.email} className="flex items-center gap-3 py-1">
                  <Initial text={person.email} />
                  <p className="min-w-0 flex-1 truncate text-sm text-fg">{person.email}</p>
                  <Select value={person.role} onValueChange={(v) => changeRole(person.email, v)}>
                    <SelectTrigger className={inlineSelect} aria-label={`Access for ${person.email}`}>
                      <SelectValue>{ROLE_LABELS[person.role]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent align="end" className="w-44">
                      <SelectItem value="viewer">Viewer</SelectItem>
                      <SelectItem value="editor">Editor</SelectItem>
                      <SelectItem value="remove">Remove access</SelectItem>
                      <SelectItem value="block" className="text-bad">
                        Block
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </li>
              ))}
              {current.classes.map((c) => (
                <li key={c.classId} className="flex items-center gap-3 py-1">
                  <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-tint text-fg-muted">
                    <Users className="size-3.5" />
                  </span>
                  <p className="min-w-0 flex-1 truncate text-sm text-fg">
                    {c.name} <span className="text-fg-faint">(class)</span>
                  </p>
                  <Select value={c.role} onValueChange={(v) => changeClassRole(c.classId, v)}>
                    <SelectTrigger className={inlineSelect} aria-label={`Access for the class ${c.name}`}>
                      <SelectValue>{ROLE_LABELS[c.role]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent align="end" className="w-44">
                      <SelectItem value="viewer">Viewer</SelectItem>
                      <SelectItem value="editor">Editor</SelectItem>
                      <SelectItem value="remove">Stop sharing</SelectItem>
                    </SelectContent>
                  </Select>
                </li>
              ))}
            </ul>
          )}
          {unsharedClasses.length > 0 && !isLoading && (
            <Select value="" onValueChange={addClass}>
              <SelectTrigger className={cn(inlineSelect, "-ml-2 mt-1 text-accent [&>svg]:hidden")} aria-label="Share with a class">
                <span className="flex items-center gap-1.5">
                  <Users className="size-3.5" /> Share with a class
                </span>
              </SelectTrigger>
              <SelectContent align="start" className="w-60">
                {unsharedClasses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </section>

        <section className="flex items-center gap-3">
          <span
            aria-hidden
            className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", anyone ? "bg-accent-fill/15 text-accent" : "bg-tint text-fg-muted")}
          >
            {anyone ? <Globe className="size-3.5" /> : <Lock className="size-3.5" />}
          </span>
          <div className="min-w-0 flex-1">
            <Select value={current.linkAccess} onValueChange={(v) => void save({ linkAccess: v as LinkAccess }).catch(failed("Couldn't change who can open the link"))} disabled={isLoading}>
              <SelectTrigger className={cn(inlineSelect, "-ml-2 font-medium")} aria-label="Who can open the link">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="w-64" align="start">
                <SelectItem value="restricted">Restricted</SelectItem>
                <SelectItem value="anyone">Anyone with the link</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-meta text-fg-muted">
              {anyone ? "Anyone with the link can view, no account needed." : "Only the people above, signed in."}
            </p>
          </div>
        </section>

        <section className="-mx-1">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            className="flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left text-[0.8125rem] transition-colors hover:bg-tint/60"
          >
            <ChevronDown className={cn("size-4 shrink-0 text-fg-faint transition-transform", !moreOpen && "-rotate-90")} />
            <span className="font-medium text-fg">More settings</span>
            {!moreOpen && (
              <span className={cn("ml-auto truncate text-meta", unpublished ? "text-warn" : "text-fg-faint")}>
                {unpublished ? "Changes not published" : summary}
              </span>
            )}
          </button>

          {moreOpen && (
            <div className="mt-2 space-y-4 px-1 pl-7">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[0.8125rem] text-fg">Link shows</span>
                  <Select value={current.linkVersion} onValueChange={(v) => void save({ linkVersion: v as LinkVersion }).catch(failed("Couldn't change what the link shows"))} disabled={isLoading}>
                    <SelectTrigger className={cn(inlineSelect, "-mr-2")} aria-label="Which version the link shows">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="w-56" align="end">
                      <SelectItem value="live">Latest version</SelectItem>
                      <SelectItem value="published">A published version</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-meta text-fg-muted">
                  {!publishedMode
                    ? "Every change appears at the link straight away."
                    : !current.published
                      ? "Publishing version 1..."
                      : `Viewers see version ${current.published.version}, published ${formatDistanceToNow(parseISO(current.published.publishedAt), { addSuffix: true })}. Editors work on the latest.`}
                </p>
                {publishedMode && current.published && (
                  current.published.hasChanges ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Button size="sm" variant="outline" onClick={publishCurrent} disabled={publish.isPending}>
                        {publish.isPending ? "Updating..." : "Update to current version"}
                      </Button>
                      <span className="text-meta text-warn">Changed since version {current.published.version}</span>
                    </div>
                  ) : (
                    <p className="mt-0.5 flex items-center gap-1 text-meta text-fg-faint">
                      <Check className="size-3.5" /> Same as your note now
                    </p>
                  )
                )}
              </div>

              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  className="mt-0.5"
                  checked={current.allowCopy}
                  disabled={isLoading}
                  onCheckedChange={(checked) => void save({ allowCopy: checked === true }).catch(failed("Couldn't change copying"))}
                />
                <span className="min-w-0">
                  <span className="block text-[0.8125rem] text-fg">Viewers can copy the text</span>
                  <span className="block text-meta text-fg-muted">When off: no selecting, copying or printing. Can't stop a screenshot.</span>
                </span>
              </label>

              <div>
                <p className="text-[0.8125rem] text-fg">Blocked</p>
                {current.blocked.length === 0 ? (
                  <p className="text-meta text-fg-muted">Nobody. Block someone from their access menu above, or from the version history.</p>
                ) : (
                  <>
                    <p className="text-meta text-fg-muted">They can't open the note, even with the link, and can't be added.</p>
                    <ul className="mt-1 divide-y divide-rule">
                      {current.blocked.map((email) => (
                        <li key={email} className="flex items-center justify-between gap-3 py-1">
                          <span className="min-w-0 truncate text-[0.8125rem] text-fg-muted">{email}</span>
                          <Button variant="ghost" size="sm" onClick={() => unblock(email)} disabled={update.isPending}>
                            Unblock
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>
          )}
        </section>

        <InlineError>{loadError ? getErrorMessage(loadError, "Could not load who this note is shared with") : null}</InlineError>

        <DialogFooter className="sm:justify-between">
          <Button variant="outline" onClick={() => void copyLink()} disabled={isLoading || Boolean(loadError)}>
            {copied ? <Check /> : <Link2 />} {copied ? "Link copied" : "Copy link"}
          </Button>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>

      <ConfirmDialog
        open={confirmBlock !== null}
        onOpenChange={(o) => !o && setConfirmBlock(null)}
        title={`Block ${confirmBlock ?? ""}?`}
        description="They lose access to this note at once, also through the link, and can't be added again until you unblock them. Changes they made stay; you can undo them in the version history."
        confirmLabel="Block"
        destructive
        isLoading={block.isPending}
        onConfirm={blockConfirmed}
      />
    </Dialog>
  );
}
