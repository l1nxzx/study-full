import { ClipboardPen, EyeOff, Users } from "lucide-react";
import { Link } from "react-router-dom";
import type { ClassFeedNote, ClassFeedTest } from "@/api/classGroups";
import { SubjectLabel } from "@/components/shared/SubjectSwatch";
import { Button } from "@/components/ui/button";
import { SharedSubjectMenu } from "@/components/notes/SharedSubjectMenu";
import { useT } from "@/i18n";
import { formatDateShort } from "@/lib/date";
import type { Subject } from "@/types";

// What classmates shared with your classes (or your groups), shown with your own notes and tests:
// the Notes and Tests lists and a subject's page (services/classFeed.service.ts). Each says which
// class (and group) it came from and who wrote it.

function From({ className, groupName, author }: { className: string; groupName: string | null; author: string }) {
  const t = useT().notes.list;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Users className="size-3 shrink-0" aria-hidden />
      <span className="truncate">
        {t.fromClass(className)}
        {groupName && ` · ${groupName}`} · {author}
      </span>
    </span>
  );
}

/** "Test", with its icon: a shared test among notes. */
function TestMark() {
  const t = useT().notes.list;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-tint px-1.5 py-0.5 text-meta font-medium text-fg-muted">
      <ClipboardPen className="size-3" aria-hidden /> {t.test}
    </span>
  );
}

export function ClassNoteRow({
  note,
  subject,
  showSubject = true,
  onHide,
}: {
  note: ClassFeedNote;
  subject?: Subject;
  showSubject?: boolean;
  /** Hide this one from your notes (e.g. you have your own notes on it). */
  onHide?: () => void;
}) {
  const c = useT().account.classPage;
  const t = useT().notes.list;
  const row = (
    <Link to={`/shared/${note.token}`} className="group flex min-w-0 flex-1 gap-6 py-3.5 transition-opacity active:opacity-60">
      <div className="min-w-0 flex-1">
        <p className="truncate font-serif text-[1.0625rem] font-medium leading-snug text-fg transition-colors [font-variation-settings:'opsz'_20] group-hover:text-accent">
          {note.title}
        </p>
        <p className="mt-1.5 flex min-w-0 items-center gap-2 text-meta text-fg-faint">
          {showSubject && subject && <SubjectLabel name={subject.name} color={subject.color} />}
          {showSubject && subject && <span aria-hidden>·</span>}
          <From className={note.className} groupName={note.groupName} author={note.owner.name ?? note.owner.email ?? c.aClassmate} />
        </p>
      </div>
      <div className="shrink-0 pt-1 text-meta text-fg-faint tabular">{formatDateShort(note.date)}</div>
    </Link>
  );
  if (!onHide) return row;
  return (
    <div className="flex items-start gap-1">
      {row}
      <SharedSubjectMenu noteId={note.id} subjectId={note.subjectId} chosen={note.subjectChosen} />
      <Button variant="ghost" size="icon-sm" className="mt-2.5 shrink-0 text-fg-faint" onClick={onHide} aria-label={t.hideClassNote(note.title)} title={t.hideClassNoteTitle}>
        <EyeOff />
      </Button>
    </div>
  );
}

export function ClassTestRow({ test, subject, showSubject = true }: { test: ClassFeedTest; subject?: Subject; showSubject?: boolean }) {
  const c = useT().account.classPage;
  return (
    <Link to={test.openAttemptId ? `/tests/attempts/${test.openAttemptId}` : `/tests/${test.id}`} className="group flex gap-6 py-3.5 transition-opacity active:opacity-60">
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2">
          <TestMark />
          <span className="truncate font-serif text-[1.0625rem] font-medium leading-snug text-fg transition-colors group-hover:text-accent">{test.title || c.testFallback}</span>
        </p>
        <p className="mt-1.5 flex min-w-0 items-center gap-2 text-meta text-fg-faint">
          {showSubject && subject && <SubjectLabel name={subject.name} color={subject.color} />}
          {showSubject && subject && <span aria-hidden>·</span>}
          <From className={test.className} groupName={test.groupName} author={test.authorName} />
        </p>
      </div>
      <div className="shrink-0 pt-1 text-meta tabular text-fg-muted">
        {test.openAttemptId ? c.inProgress : test.bestPercent !== null ? c.best(Math.round(test.bestPercent)) : c.notTaken}
      </div>
    </Link>
  );
}
