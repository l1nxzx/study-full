import { Users } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";
import { formatDateShort } from "@/lib/date";
import type { SavedSharedNote, Subject } from "@/types";
import { SubjectLabel } from "@/components/shared/SubjectSwatch";
import { SharedSubjectMenu } from "./SharedSubjectMenu";

/**
 * A note someone shared, added to the notes list. It looks like the user's own notes, marked as
 * shared; once the owner withdraws access it stays in the list, says so, and can be removed.
 */
export function SavedNoteRow({ note, onRemove, removing, subject }: { note: SavedSharedNote; onRemove: () => void; removing?: boolean; subject?: Subject }) {
  const t = useT().notes;
  if (note.access === "lost") {
    return (
      <div className="flex items-start gap-6 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-[1.0625rem] font-medium leading-snug text-fg-faint [font-variation-settings:'opsz'_20]">{note.title}</p>
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-fg-muted">
            {t.savedRow.lost}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onRemove} disabled={removing} className="shrink-0">
          {t.savedRow.remove}
        </Button>
      </div>
    );
  }

  const access = note.role === "editor" ? t.shared.canEdit : t.shared.viewOnly;
  return (
    <div className="flex items-start gap-1">
    <Link to={`/shared/${note.token}`} className="group flex min-w-0 flex-1 gap-6 py-3.5 transition-opacity active:opacity-60">
      <div className="min-w-0 flex-1">
        <p className="truncate font-serif text-[1.0625rem] font-medium leading-snug text-fg transition-colors [font-variation-settings:'opsz'_20] group-hover:text-accent">
          {note.title}
        </p>
        <p className="mt-1.5 flex items-center gap-1.5 text-meta text-fg-faint">
          {subject && <SubjectLabel name={subject.name} color={subject.color} />}
          {subject && <span aria-hidden>·</span>}
          <Users className="size-3.5 shrink-0" />
          <span className="truncate">
            {t.savedRow.shared(note.ownerName || null, access)}
          </span>
          {note.date && (
            <>
              <span aria-hidden className="@xl:hidden">·</span>
              <span className="tabular @xl:hidden">{formatDateShort(note.date)}</span>
            </>
          )}
        </p>
      </div>
      {note.date && (
        <div className="hidden w-40 shrink-0 flex-col items-end pt-1 text-meta text-fg-faint @xl:flex">
          <span className="tabular">{formatDateShort(note.date)}</span>
        </div>
      )}
    </Link>
    <SharedSubjectMenu noteId={note.noteId} subjectId={note.subjectId} chosen={note.subjectChosen} />
    </div>
  );
}
