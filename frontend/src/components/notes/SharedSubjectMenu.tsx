import { Check, Tag } from "lucide-react";
import { SubjectSwatch } from "@/components/shared/SubjectSwatch";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useChooseSharedNoteSubject } from "@/hooks/useSharing";
import { useSubjects } from "@/hooks/useSubjects";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

// Which of your subjects a note someone shared with you goes under. Automatic: your subject with the
// same code as the owner's (when they share it); or one you pick; or none.
export function SharedSubjectMenu({ noteId, subjectId, chosen }: { noteId: string; subjectId: string | null; chosen: boolean }) {
  const t = useT().notes.sharedSubject;
  const { data: subjects } = useSubjects();
  const choose = useChooseSharedNoteSubject();
  const pick = (value: string | null | "auto") => choose.mutate({ noteId, subjectId: value });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="mt-2.5 shrink-0 text-fg-faint" aria-label={t.label} title={t.label} disabled={choose.isPending}>
          <Tag />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-60 overflow-y-auto">
        <DropdownMenuItem onSelect={() => pick("auto")}>
          <Check className={cn(chosen && "invisible")} /> {t.automatic}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {(subjects ?? []).map((s) => (
          <DropdownMenuItem key={s.id} onSelect={() => pick(s.id)}>
            <Check className={cn(!(chosen && subjectId === s.id) && "invisible")} />
            <SubjectSwatch color={s.color} /> <span className="truncate">{s.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => pick(null)}>
          <Check className={cn(!(chosen && subjectId === null) && "invisible")} /> {t.none}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
