import { CornerDownRight, Users } from "lucide-react";
import type { ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { audienceKey, useClassesWithQuestions, type Audience } from "@/hooks/useClassGroups";
import { useT } from "@/i18n";
import { childQuestions, treeOrder } from "@/lib/classQuestions";
import { cn } from "@/lib/utils";
import type { ClassQuestion } from "@/types";

// Who to share a note or test with: a class, or one of its groups. The menu is laid out like the
// class's questions: each class, then each question as a heading with its answers, and a
// follow-up question under the answer it belongs to ("German" > "German group" > 1, 2).

interface Props {
  /** The button that opens the menu. */
  trigger: ReactNode;
  onPick: (audience: Audience | null) => void;
  /** Already chosen ones, left out. */
  exclude?: Set<string>;
  /** Classes left out entirely (a test goes to a class or one of its groups, once). */
  excludeClasses?: Set<string>;
  /** A first item for "nobody" (when choosing before writing a test). */
  noneLabel?: string;
  align?: "start" | "end";
}

export function AudiencePicker({ trigger, onPick, exclude, excludeClasses, noneLabel, align = "start" }: Props) {
  const t = useT().account.classGroups;
  const classes = useClassesWithQuestions().filter((c) => !excludeClasses?.has(c.id));
  const allowed = (a: Audience) => !exclude?.has(audienceKey(a));

  function answers(classId: string, className: string, q: ClassQuestion, all: ClassQuestion[], depth: number): ReactNode {
    return q.answers.map((a) => {
      const audience: Audience = { classId, className, group: { questionId: q.id, answerId: a.id }, groupName: `${q.label}: ${a.label}` };
      const followUps = childQuestions(all, q.id).filter((f) => f.showIf?.answerId === a.id);
      return (
        <div key={a.id}>
          {allowed(audience) && (
            <DropdownMenuItem onSelect={() => onPick(audience)} style={{ paddingLeft: `${0.625 + depth * 0.75}rem` }}>
              {a.label}
            </DropdownMenuItem>
          )}
          {followUps.map((f) => (
            <div key={f.id}>
              <DropdownMenuLabel className="flex items-center gap-1" style={{ paddingLeft: `${0.625 + (depth + 1) * 0.75}rem` }}>
                <CornerDownRight className="size-3" /> {f.label}
              </DropdownMenuLabel>
              {answers(classId, className, f, all, depth + 2)}
            </div>
          ))}
        </div>
      );
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="max-h-[min(24rem,70vh)] w-72 overflow-y-auto">
        {noneLabel && (
          <>
            <DropdownMenuItem onSelect={() => onPick(null)}>{noneLabel}</DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {classes.map((c, ci) => {
          const whole: Audience = { classId: c.id, className: c.name, group: null, groupName: null };
          const ordered = treeOrder(c.questions);
          return (
            <div key={c.id}>
              {ci > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="flex items-center gap-1.5 text-fg-muted">
                <Users className="size-3.5" /> {c.name}
              </DropdownMenuLabel>
              {allowed(whole) && <DropdownMenuItem onSelect={() => onPick(whole)}>{t.wholeClass}</DropdownMenuItem>}
              {childQuestions(ordered, null).map((q) => (
                <div key={q.id}>
                  <DropdownMenuLabel className={cn("mt-1 pl-2.5")}>{q.label}</DropdownMenuLabel>
                  {answers(c.id, c.name, q, ordered, 1)}
                </div>
              ))}
            </div>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
