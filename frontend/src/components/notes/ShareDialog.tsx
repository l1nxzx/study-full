import { formatDistanceToNow, parseISO } from "date-fns";
import { Check, Globe, History, Link2, Lock, Radio } from "lucide-react";
import { useState, type FormEvent } from "react";
import { getErrorMessage } from "@/api/client";
import { shareUrl } from "@/api/sharing";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useNoteSharing, usePublishVersion, useUpdateSharing } from "@/hooks/useSharing";
import { useToast } from "@/hooks/useToast";
import { cn } from "@/lib/utils";
import type { LinkAccess, LinkVersion, NoteSharing, ShareRole } from "@/types";

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

const ROLE_LABELS: Record<ShareRole, string> = { viewer: "Viewer", editor: "Editor" };

function Initial({ text }: { text: string }) {
  return (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-tint text-[0.8125rem] font-medium uppercase text-fg-muted">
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
// choose whether anyone with the link may read it. Every change is saved as it is made.
export function ShareDialog({ open, onOpenChange, noteId, noteTitle }: { open: boolean; onOpenChange: (open: boolean) => void; noteId: string; noteTitle: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: sharing, isLoading, error: loadError } = useNoteSharing(noteId, open);
  const update = useUpdateSharing(noteId);
  const publish = usePublishVersion(noteId);
  const [draft, setDraft] = useState("");
  const [newRole, setNewRole] = useState<ShareRole>("viewer");
  const [inputError, setInputError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const current: NoteSharing = sharing ?? { token: null, linkAccess: "restricted", linkVersion: "live", allowCopy: true, people: [], published: null };
  const ownEmail = user?.email.toLowerCase() ?? "";

  // Every change sends the whole setting, with the parts not being changed as they are.
  function save(next: Partial<Pick<NoteSharing, "linkAccess" | "linkVersion" | "allowCopy" | "people">>) {
    return update.mutateAsync({ linkAccess: current.linkAccess, linkVersion: current.linkVersion, allowCopy: current.allowCopy, people: current.people, ...next });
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
    setInputError(null);
    const people = [...current.people.filter((p) => !emails.includes(p.email)), ...emails.map((email) => ({ email, role: newRole }))];
    void save({ linkAccess: current.linkAccess, people }).then(
      () => setDraft(""),
      (err) => setInputError(getErrorMessage(err, "Could not share the note"))
    );
  }

  function changeRole(email: string, value: string) {
    const people =
      value === "remove" ? current.people.filter((p) => p.email !== email) : current.people.map((p) => (p.email === email ? { ...p, role: value as ShareRole } : p));
    void save({ linkAccess: current.linkAccess, people }).catch((err) =>
      toast({ title: "Couldn't change access", description: getErrorMessage(err), variant: "destructive" })
    );
  }

  function changeLinkAccess(value: LinkAccess) {
    void save({ linkAccess: value, people: current.people }).catch((err) =>
      toast({ title: "Couldn't change who can open the link", description: getErrorMessage(err), variant: "destructive" })
    );
  }

  function changeLinkVersion(value: LinkVersion) {
    void save({ linkVersion: value }).catch((err) =>
      toast({ title: "Couldn't change what the link shows", description: getErrorMessage(err), variant: "destructive" })
    );
  }

  function publishCurrent() {
    publish.mutate(undefined, {
      onSuccess: (data) => toast({ title: data.published ? `Version ${data.published.version} is now at the link` : "The link shows your note as it is now" }),
      onError: (err) => toast({ title: "Couldn't update the shared version", description: getErrorMessage(err), variant: "destructive" }),
    });
  }

  async function copyLink() {
    let token = current.token;
    if (!token) {
      // The link is made the first time it is needed.
      try {
        token = (await save({ linkAccess: current.linkAccess, people: current.people })).token;
      } catch (err) {
        toast({ title: "Couldn't create the link", description: getErrorMessage(err), variant: "destructive" });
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="truncate">Share "{noteTitle}"</DialogTitle>
          <DialogDescription>Choose who can open the link and which version of the note it shows.</DialogDescription>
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
            <div className="space-y-3 py-2">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-8 w-1/2" />
            </div>
          ) : (
            <ul className="divide-y divide-rule">
              <li className="flex items-center gap-3 py-2.5">
                <Initial text={user?.name || ownEmail} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-fg">{user?.name ? `${user.name} (you)` : "You"}</p>
                  <p className="truncate text-meta text-fg-faint">{ownEmail}</p>
                </div>
                <span className="pr-1 text-[0.8125rem] text-fg-faint">Owner</span>
              </li>
              {current.people.map((person) => (
                <li key={person.email} className="flex items-center gap-3 py-2.5">
                  <Initial text={person.email} />
                  <p className="min-w-0 flex-1 truncate text-sm text-fg">{person.email}</p>
                  <Select value={person.role} onValueChange={(v) => changeRole(person.email, v)}>
                    <SelectTrigger className="h-8 w-[6.5rem] border-transparent bg-transparent text-[0.8125rem] hover:bg-tint sm:h-8" aria-label={`Access for ${person.email}`}>
                      <SelectValue>{ROLE_LABELS[person.role]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent align="end" className="w-44">
                      <SelectItem value="viewer">Viewer</SelectItem>
                      <SelectItem value="editor">Editor</SelectItem>
                      <SelectItem value="remove" className="text-bad">
                        Remove access
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </li>
              ))}
            </ul>
          )}
          {current.people.length > 0 && (
            <p className="mt-1 text-meta text-fg-faint">Nobody gets an email: send them the link. Viewers can read and study it; editors can also change it.</p>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-[0.8125rem] font-medium text-fg">General access</h3>
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", anyone ? "bg-accent-fill/15 text-accent" : "bg-tint text-fg-muted")}
            >
              {anyone ? <Globe className="size-4" /> : <Lock className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <Select value={current.linkAccess} onValueChange={(v) => changeLinkAccess(v as LinkAccess)} disabled={isLoading}>
                <SelectTrigger className="-ml-2 h-8 w-auto gap-1.5 border-transparent bg-transparent px-2 font-medium hover:bg-tint sm:h-8" aria-label="Who can open the link">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="w-64" align="start">
                  <SelectItem value="restricted">Restricted</SelectItem>
                  <SelectItem value="anyone">Anyone with the link</SelectItem>
                </SelectContent>
              </Select>
              <p className="mt-0.5 text-meta text-fg-muted">
                {anyone
                  ? "Anyone with the link can read it, no account needed. Only the editors above can change it."
                  : "Only the people above can open it with the link, after signing in."}
              </p>
            </div>
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-[0.8125rem] font-medium text-fg">Link shows</h3>
          <div className="flex items-start gap-3">
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-tint text-fg-muted">
              {publishedMode ? <History className="size-4" /> : <Radio className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <Select value={current.linkVersion} onValueChange={(v) => changeLinkVersion(v as LinkVersion)} disabled={isLoading}>
                <SelectTrigger className="-ml-2 h-8 w-auto gap-1.5 border-transparent bg-transparent px-2 font-medium hover:bg-tint sm:h-8" aria-label="Which version the link shows">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="w-64" align="start">
                  <SelectItem value="live">Latest version</SelectItem>
                  <SelectItem value="published">A published version</SelectItem>
                </SelectContent>
              </Select>
              {!publishedMode && <p className="mt-0.5 text-meta text-fg-muted">Every change you make appears at the link straight away.</p>}
              {publishedMode && !current.published && <p className="mt-0.5 text-meta text-fg-muted">Publishing version 1...</p>}
              {publishedMode && current.published && (
                <>
                  <p className="mt-0.5 text-meta text-fg-muted">
                    Viewers see version {current.published.version}, published {formatDistanceToNow(parseISO(current.published.publishedAt), { addSuffix: true })}.
                    Your changes stay private until you update it. Editors work on the latest.
                  </p>
                  {current.published.hasChanges ? (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <Button size="sm" variant="outline" onClick={publishCurrent} disabled={publish.isPending}>
                        {publish.isPending ? "Updating..." : "Update to current version"}
                      </Button>
                      <span className="text-meta text-fg-faint">You've changed the note since version {current.published.version}.</span>
                    </div>
                  ) : (
                    <p className="mt-1 flex items-center gap-1 text-meta text-fg-faint">
                      <Check className="size-3.5" /> Same as your note now
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </section>

        <label className="flex cursor-pointer items-start gap-3">
          <Checkbox
            className="mt-0.5"
            checked={current.allowCopy}
            disabled={isLoading}
            onCheckedChange={(checked) =>
              void save({ allowCopy: checked === true }).catch((err) =>
                toast({ title: "Couldn't change copying", description: getErrorMessage(err), variant: "destructive" })
              )
            }
          />
          <span className="min-w-0">
            <span className="block text-[0.8125rem] font-medium text-fg">Viewers can copy the text</span>
            <span className="block text-meta text-fg-muted">
              When off, selecting, copying and printing are turned off for viewers. It deters copying but can't stop a screenshot.
            </span>
          </span>
        </label>

        <InlineError>{loadError ? getErrorMessage(loadError, "Could not load who this note is shared with") : null}</InlineError>

        <DialogFooter className="sm:justify-between">
          <Button variant="outline" onClick={() => void copyLink()} disabled={isLoading || Boolean(loadError)}>
            {copied ? <Check /> : <Link2 />} {copied ? "Link copied" : "Copy link"}
          </Button>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
