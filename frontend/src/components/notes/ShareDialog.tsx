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
import { AudiencePicker } from "@/components/classes/AudiencePicker";
import { audienceKey, useAudiences } from "@/hooks/useClassGroups";
import { useBlockPerson, useNoteSharing, usePublishVersion, useUpdateSharing } from "@/hooks/useSharing";
import { useToast } from "@/hooks/useToast";
import { dateLocale, tr, useT } from "@/i18n";
import { cn } from "@/lib/utils";
import type { LinkAccess, LinkVersion, NoteSharing, ShareRole } from "@/types";

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

// Getters, so they are read in the current language each time.
const ROLE_LABELS: Record<ShareRole, string> = {
  get viewer() { return tr().notes.share.roles.viewer; },
  get editor() { return tr().notes.share.roles.editor; },
};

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
  const t = useT().notes.share;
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
    shareSubject: true,
    blocked: [],
    classes: [],
    people: [],
    published: null,
  };
  const ownEmail = user?.email.toLowerCase() ?? "";

  // Every change sends the whole setting, with the parts not being changed as they are.
  function save(next: Partial<Pick<NoteSharing, "linkAccess" | "linkVersion" | "allowCopy" | "shareSubject" | "blocked" | "people" | "classes">>) {
    return update.mutateAsync({
      linkAccess: current.linkAccess,
      linkVersion: current.linkVersion,
      allowCopy: current.allowCopy,
      shareSubject: current.shareSubject,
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
      setInputError(t.invalidEmails(invalid.join(", "), invalid.length));
      return;
    }
    if (emails.includes(ownEmail)) {
      setInputError(t.thatsYou);
      return;
    }
    const blocked = emails.filter((email) => current.blocked.includes(email));
    if (blocked.length) {
      setInputError(t.blockedEmails(blocked.join(", "), blocked.length));
      setMoreOpen(true);
      return;
    }
    setInputError(null);
    const people = [...current.people.filter((p) => !emails.includes(p.email)), ...emails.map((email) => ({ email, role: newRole }))];
    void save({ people }).then(
      () => setDraft(""),
      (err) => setInputError(getErrorMessage(err, t.failed.share))
    );
  }

  function changeRole(email: string, value: string) {
    if (value === "block") {
      setConfirmBlock(email);
      return;
    }
    const people =
      value === "remove" ? current.people.filter((p) => p.email !== email) : current.people.map((p) => (p.email === email ? { ...p, role: value as ShareRole } : p));
    void save({ people }).catch(failed(t.failed.changeAccess));
  }

  // Classes you're in, and their groups (e.g. only Spanish group 1), the note isn't shared with yet.
  const audiences = useAudiences(open);
  const sharedKeys = new Set(current.classes.map(audienceKey));
  const unshared = audiences.filter((a) => !sharedKeys.has(audienceKey(a)));
  function addClass(key: string) {
    const a = audiences.find((x) => audienceKey(x) === key);
    if (!a) return;
    void save({ classes: [...current.classes, { classId: a.classId, role: "viewer", name: a.className, group: a.group, groupName: a.groupName }] }).catch(failed(t.failed.shareClass));
  }
  function changeClassRole(key: string, value: string) {
    const classes =
      value === "remove" ? current.classes.filter((c) => audienceKey(c) !== key) : current.classes.map((c) => (audienceKey(c) === key ? { ...c, role: value as ShareRole } : c));
    void save({ classes }).catch(failed(t.failed.changeClassAccess));
  }

  function blockConfirmed() {
    const email = confirmBlock;
    if (!email) return;
    block.mutate(email, {
      onSuccess: () => {
        setConfirmBlock(null);
        toast({ title: t.blocked(email), description: t.blockedDescription });
      },
      onError: failed(t.failed.block),
    });
  }

  function unblock(email: string) {
    void save({ blocked: current.blocked.filter((e) => e !== email) }).catch(failed(t.failed.unblock));
  }

  function publishCurrent() {
    publish.mutate(undefined, {
      onSuccess: (data) => toast({ title: data.published ? t.publishedAtLink(data.published.version) : t.linkShowsNow }),
      onError: failed(t.failed.publish),
    });
  }

  async function copyLink() {
    let token = current.token;
    if (!token) {
      // The link is made the first time it is needed.
      try {
        token = (await save({})).token;
      } catch (err) {
        failed(t.failed.createLink)(err);
        return;
      }
    }
    if (!token) return;
    const url = shareUrl(token);
    if (await copyText(url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast({ title: t.copyThisLink, description: url });
    }
  }

  const anyone = current.linkAccess === "anyone";
  const publishedMode = current.linkVersion === "published";
  const unpublished = publishedMode && current.published?.hasChanges;
  // What "More settings" holds, readable while it is closed.
  const summary = [
    publishedMode ? (current.published ? t.summaryVersion(current.published.version) : t.summaryPublished) : t.summaryLatest,
    current.allowCopy ? null : t.summaryNoCopying,
    current.blocked.length ? t.summaryBlocked(current.blocked.length) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="gap-4 sm:max-w-lg"
        // Opening Share doesn't jump into the email field (on a phone that pops up the keyboard):
        // people usually look at who has access first. Focus goes to the dialog itself instead.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="truncate">{t.title(noteTitle)}</DialogTitle>
          <DialogDescription className="text-[0.8125rem]">{t.description}</DialogDescription>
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
              placeholder={t.addPeople}
              aria-label={t.addPeople}
              className="min-w-0 flex-1"
            />
            <Select value={newRole} onValueChange={(v) => setNewRole(v as ShareRole)}>
              <SelectTrigger className="w-28" aria-label={t.newRoleLabel}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="viewer">{t.roles.viewer}</SelectItem>
                <SelectItem value="editor">{t.roles.editor}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {draft.trim() && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-meta text-fg-faint">{t.separateHint}</p>
              <Button type="submit" size="sm" disabled={update.isPending}>
                {t.share}
              </Button>
            </div>
          )}
          <InlineError>{inputError}</InlineError>
        </form>

        <section>
          <h3 className="mb-1 text-[0.8125rem] font-medium text-fg">{t.peopleWithAccess}</h3>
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
                  {ownEmail} <span className="text-fg-faint">{t.you}</span>
                </p>
                <span className="px-2 text-[0.8125rem] text-fg-faint">{t.owner}</span>
              </li>
              {current.people.map((person) => (
                <li key={person.email} className="flex items-center gap-3 py-1">
                  <Initial text={person.email} />
                  <p className="min-w-0 flex-1 truncate text-sm text-fg">{person.email}</p>
                  <Select value={person.role} onValueChange={(v) => changeRole(person.email, v)}>
                    <SelectTrigger className={inlineSelect} aria-label={t.accessFor(person.email)}>
                      <SelectValue>{ROLE_LABELS[person.role]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent align="end" className="w-44">
                      <SelectItem value="viewer">{t.roles.viewer}</SelectItem>
                      <SelectItem value="editor">{t.roles.editor}</SelectItem>
                      <SelectItem value="remove">{t.removeAccess}</SelectItem>
                      <SelectItem value="block" className="text-bad">
                        {t.block}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </li>
              ))}
              {current.classes.map((c) => (
                <li key={audienceKey(c)} className="flex items-center gap-3 py-1">
                  <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-tint text-fg-muted">
                    <Users className="size-3.5" />
                  </span>
                  <p className="min-w-0 flex-1 truncate text-sm text-fg">
                    {c.name} <span className="text-fg-faint">{c.groupName ? `· ${c.groupName}` : t.classSuffix}</span>
                  </p>
                  <Select value={c.role} onValueChange={(v) => changeClassRole(audienceKey(c), v)}>
                    <SelectTrigger className={inlineSelect} aria-label={t.accessForClass(c.name)}>
                      <SelectValue>{ROLE_LABELS[c.role]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent align="end" className="w-44">
                      <SelectItem value="viewer">{t.roles.viewer}</SelectItem>
                      <SelectItem value="editor">{t.roles.editor}</SelectItem>
                      <SelectItem value="remove">{t.stopSharing}</SelectItem>
                    </SelectContent>
                  </Select>
                </li>
              ))}
            </ul>
          )}
          {unshared.length > 0 && !isLoading && (
            <div className="-ml-2 mt-1">
              <AudiencePicker
                exclude={sharedKeys}
                onPick={(a) => a && addClass(audienceKey(a))}
                trigger={
                  <Button variant="ghost" size="sm" className="h-8 gap-1.5 whitespace-nowrap px-2 text-[0.8125rem] text-accent hover:text-accent">
                  <Users className="size-3.5" /> {t.shareWithClass}
                </Button>
                }
              />
            </div>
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
            <Select value={current.linkAccess} onValueChange={(v) => void save({ linkAccess: v as LinkAccess }).catch(failed(t.failed.linkAccess))} disabled={isLoading}>
              <SelectTrigger className={cn(inlineSelect, "-ml-2 font-medium")} aria-label={t.whoCanOpen}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="w-64" align="start">
                <SelectItem value="restricted">{t.restricted}</SelectItem>
                <SelectItem value="anyone">{t.anyone}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-meta text-fg-muted">
              {anyone ? t.anyoneHint : t.restrictedHint}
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
            <span className="font-medium text-fg">{t.moreSettings}</span>
            {!moreOpen && (
              <span className={cn("ml-auto truncate text-meta", unpublished ? "text-warn" : "text-fg-faint")}>
                {unpublished ? t.notPublished : summary}
              </span>
            )}
          </button>

          {moreOpen && (
            // One row per setting: what it is on the left, the control on the right, its effect below.
            <div className="mt-2 divide-y divide-rule rounded-md border border-rule">
              <div className="px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[0.8125rem] font-medium text-fg">{t.linkShows}</span>
                  <Select value={current.linkVersion} onValueChange={(v) => void save({ linkVersion: v as LinkVersion }).catch(failed(t.failed.linkVersion))} disabled={isLoading}>
                    <SelectTrigger className={cn(inlineSelect, "-mr-2")} aria-label={t.whichVersion}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="w-56" align="end">
                      <SelectItem value="live">{t.latestVersion}</SelectItem>
                      <SelectItem value="published">{t.aPublishedVersion}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-meta text-fg-muted">
                  {!publishedMode
                    ? t.liveHint
                    : !current.published
                      ? t.publishingFirst
                      : t.publishedHint(current.published.version, formatDistanceToNow(parseISO(current.published.publishedAt), { addSuffix: true, locale: dateLocale() }))}
                </p>
                {publishedMode && current.published && (
                  current.published.hasChanges ? (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Button size="sm" variant="outline" onClick={publishCurrent} disabled={publish.isPending}>
                        {publish.isPending ? t.updating : t.updateToCurrent}
                      </Button>
                      <span className="text-meta text-warn">{t.changedSince(current.published.version)}</span>
                    </div>
                  ) : (
                    <p className="mt-0.5 flex items-center gap-1 text-meta text-fg-faint">
                      <Check className="size-3.5" /> {t.sameAsNow}
                    </p>
                  )
                )}
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[0.8125rem] font-medium text-fg">{t.allowCopy}</span>
                  <span className="block text-meta text-fg-muted">{t.allowCopyHint}</span>
                </span>
                <Checkbox
                  checked={current.allowCopy}
                  disabled={isLoading}
                  onCheckedChange={(checked) => void save({ allowCopy: checked === true }).catch(failed(t.failed.copying))}
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[0.8125rem] font-medium text-fg">{t.shareSubject}</span>
                  <span className="block text-meta text-fg-muted">{t.shareSubjectHint}</span>
                </span>
                <Checkbox
                  checked={current.shareSubject}
                  disabled={isLoading}
                  onCheckedChange={(checked) => void save({ shareSubject: checked === true }).catch(failed(t.failed.shareSubject))}
                />
              </label>

              <div className="px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[0.8125rem] font-medium text-fg">{t.blockedHeading}</span>
                  <span className="text-meta text-fg-faint">{current.blocked.length || t.none}</span>
                </div>
                {current.blocked.length === 0 ? (
                  <p className="text-meta text-fg-muted">{t.nobodyBlocked}</p>
                ) : (
                  <ul className="mt-1 divide-y divide-rule">
                    {current.blocked.map((email) => (
                      <li key={email} className="flex items-center justify-between gap-3 py-1">
                        <span className="min-w-0 truncate text-[0.8125rem] text-fg-muted">{email}</span>
                        <Button variant="ghost" size="sm" onClick={() => unblock(email)} disabled={update.isPending}>
                          {t.unblock}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        <InlineError>{loadError ? getErrorMessage(loadError, t.failed.load) : null}</InlineError>

        <DialogFooter className="sm:justify-between">
          <Button variant="outline" onClick={() => void copyLink()} disabled={isLoading || Boolean(loadError)}>
            {copied ? <Check /> : <Link2 />} {copied ? t.linkCopied : t.copyLink}
          </Button>
          <Button onClick={() => onOpenChange(false)}>{t.done}</Button>
        </DialogFooter>
      </DialogContent>

      <ConfirmDialog
        open={confirmBlock !== null}
        onOpenChange={(o) => !o && setConfirmBlock(null)}
        title={t.blockQuestion(confirmBlock ?? "")}
        description={t.blockDescription}
        confirmLabel={t.block}
        destructive
        isLoading={block.isPending}
        onConfirm={blockConfirmed}
      />
    </Dialog>
  );
}
