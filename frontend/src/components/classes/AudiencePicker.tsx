import { CornerDownRight } from "lucide-react";
import type { ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { audienceKey, useClassesWithQuestions, type Audience } from "@/hooks/useClassGroups";
import { useT } from "@/i18n";
import { childQuestions, treeOrder } from "@/lib/classQuestions";
import type { ClassQuestion } from "@/types";

// Who to share a note or test with: a class, or one of its groups. Each class, then each
// question's groups, divided from the next question's; a follow-up's groups sit under the answer
// they belong to ("German" > "German group: 1", "German group: 2").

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

  // One line per answer, as "Class · Question: Answer"; a follow-up's answers right under the
  // answer they belong to, indented and named by the follow-up ("German group: 1").
  function answers(c: { id: string; name: string }, q: ClassQuestion, all: ClassQuestion[], depth: number): ReactNode {
    return q.answers.map((a) => {
      const audience: Audience = { classId: c.id, className: c.name, group: { questionId: q.id, answerId: a.id }, groupName: `${q.label}: ${a.label}` };
      const followUps = childQuestions(all, q.id).filter((f) => f.showIf?.answerId === a.id);
      return (
        <div key={a.id}>
          {allowed(audience) && (
            <DropdownMenuItem onSelect={() => onPick(audience)} style={depth ? { paddingLeft: `${0.625 + depth * 1}rem` } : undefined}>
              {depth ? (
                <span className="flex min-w-0 items-center gap-1.5">
                  <CornerDownRight className="!size-3" />
                  <span className="truncate">{audience.groupName}</span>
                </span>
              ) : (
                <span className="truncate">
                  <span className="text-fg-faint">{c.name} · </span>
                  {audience.groupName}
                </span>
              )}
            </DropdownMenuItem>
          )}
          {followUps.map((f) => (
            <div key={f.id}>{answers(c, f, all, depth + 1)}</div>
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
              {allowed(whole) && (
                <DropdownMenuItem onSelect={() => onPick(whole)}>
                  <span className="truncate">
                    {c.name} <span className="text-fg-faint">{t.wholeClassSuffix}</span>
                  </span>
                </DropdownMenuItem>
              )}
              {/* Each question's groups apart from the next one's. */}
              {childQuestions(ordered, null).map((q) => (
                <div key={q.id}>
                  <DropdownMenuSeparator />
                  {answers(c, q, ordered, 0)}
                </div>
              ))}
            </div>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
