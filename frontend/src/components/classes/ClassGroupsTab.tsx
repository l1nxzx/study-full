import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronRight, CornerDownRight, Plus, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useClassQuestions, useClassQuestionsAction } from "@/hooks/useClassGroups";
import { useToast } from "@/hooks/useToast";
import { useT } from "@/i18n";
import { addFollowUp, childQuestions, emptyAnswer, emptyQuestion, moveQuestion, removeBranch, treeOrder, visibleQuestions } from "@/lib/classQuestions";
import { cn } from "@/lib/utils";
import type { ClassAnswer, ClassGroups, ClassQuestion } from "@/types";
import { GroupQuestions } from "./GroupQuestions";

// The class page's Groups tab. A class's groups are the answers to questions its admin writes
// ("Second language: German or Spanish", then "German group: 1 or 2"), so notes and tests can be
// shared with one group instead of the whole class. Everyone: their own answers. The admin also:
// the questions (follow-ups nested under their question, moved up and down) and who is in which
// group, with who hasn't answered yet (backend services/classQuestions.service.ts).

type T = ReturnType<typeof useT>["account"]["classGroups"];

/** A titled part of the tab. Foldable ones show a one-line summary while closed. */
function Section({ title, summary, open, onToggle, children }: { title: string; summary?: ReactNode; open?: boolean; onToggle?: () => void; children: ReactNode }) {
  const foldable = onToggle !== undefined;
  return (
    <section className="border-t border-rule">
      {foldable ? (
        <button type="button" onClick={onToggle} aria-expanded={open} className="group flex min-h-11 w-full items-center gap-1.5 text-left">
          {open ? <ChevronDown className="size-4 shrink-0 text-fg-faint" /> : <ChevronRight className="size-4 shrink-0 text-fg-faint" />}
          <span className="section-title group-hover:text-accent">{title}</span>
          {summary && <span className="ml-auto truncate pl-3 text-meta text-fg-muted">{summary}</span>}
        </button>
      ) : (
        <h2 className="section-title flex min-h-11 items-center">{title}</h2>
      )}
      {(!foldable || open) && <div className={cn("pb-6", foldable && "pl-5.5 pt-1")}>{children}</div>}
    </section>
  );
}

function MyGroups({ classId, groups }: { classId: string; groups: ClassGroups }) {
  const t = useT().account.classGroups;
  const save = useClassQuestionsAction(classId, (a: Record<string, string>) => api.setMyAnswers(classId, a));
  const shown = visibleQuestions(treeOrder(groups.questions), groups.myAnswers);
  return (
    <Section title={t.yourGroups}>
      <p className="mb-3 text-[0.8125rem] text-fg-muted">{t.yourGroupsHint}</p>
      {groups.questions.length === 0 ? (
        <p className="text-[0.8125rem] text-fg-faint">{t.noQuestions}</p>
      ) : (
        <GroupQuestions compact questions={shown} value={groups.myAnswers} onChange={(q, a) => save.mutate({ ...groups.myAnswers, [q]: a })} disabled={save.isPending} />
      )}
      <InlineError className="mt-2">{save.error ? getErrorMessage(save.error, t.couldNotSave) : null}</InlineError>
    </Section>
  );
}

/** Who is in each group, laid out like the questions (follow-ups under their answer): whom to ask for notes. */
function GroupMembersList({ groups }: { groups: ClassGroups }) {
  const t = useT().account.classGroups;
  const [open, setOpen] = useState(false);
  const questions = treeOrder(groups.questions);
  const answers = (q: ClassQuestion, depth: number): ReactNode =>
    q.answers.map((a) => {
      const people = groups.groupMembers[`${q.id}:${a.id}`] ?? [];
      const followUps = childQuestions(questions, q.id).filter((f) => f.showIf?.answerId === a.id);
      return (
        <li key={a.id}>
          <div className="flex gap-3 py-1.5 text-[0.8125rem]">
            <span className="w-32 shrink-0 font-medium text-fg">{a.label}</span>
            <span className={cn("min-w-0", people.length ? "text-fg-muted" : "text-fg-faint")}>{people.length ? people.join(", ") : t.nobodyYet}</span>
          </div>
          {followUps.map((f) => (
            <div key={f.id} className="ml-4 border-l-2 border-rule pl-3">
              <p className="pt-1 text-meta text-fg-faint">{f.label}</p>
              <ul>{answers(f, depth + 1)}</ul>
            </div>
          ))}
        </li>
      );
    });
  return (
    <Section title={t.whoIsWhere} open={open} onToggle={() => setOpen((o) => !o)}>
      <div className="space-y-4">
        {childQuestions(questions, null).map((q) => (
          <div key={q.id}>
            <p className="border-b border-rule pb-1 text-meta font-medium text-fg-muted">{q.label}</p>
            <ul className="divide-y divide-rule">{answers(q, 0)}</ul>
          </div>
        ))}
      </div>
    </Section>
  );
}

function QuestionCard({ q, all, onChange, t }: { q: ClassQuestion; all: ClassQuestion[]; onChange: (next: ClassQuestion[]) => void; t: T }) {
  const parent = q.showIf ? all.find((x) => x.id === q.showIf!.questionId) : undefined;
  const siblings = childQuestions(all, q.showIf?.questionId ?? null);
  const index = siblings.findIndex((x) => x.id === q.id);
  const children = childQuestions(all, q.id);
  const update = (patch: Partial<ClassQuestion>) => onChange(all.map((x) => (x.id === q.id ? { ...x, ...patch } : x)));
  const updateAnswer = (ai: number, patch: Partial<ClassAnswer>) => update({ answers: q.answers.map((a, i) => (i === ai ? { ...a, ...patch } : a)) });

  return (
    <div>
      <div className="rounded-md border border-rule">
        {parent && (
          <div className="flex flex-wrap items-center gap-2 border-b border-rule bg-tint/40 px-3 py-1.5 text-meta text-fg-muted">
            <CornerDownRight className="size-3.5 text-fg-faint" />
            <span>{t.askedWhen(parent.label)}</span>
            <Select value={q.showIf!.answerId} onValueChange={(answerId) => update({ showIf: { questionId: parent.id, answerId } })}>
              <SelectTrigger className="h-7 w-auto min-w-24 bg-raised px-2 text-meta sm:h-7" aria-label={t.askedWhen(parent.label)}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {parent.answers.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.label || t.answerPlaceholder}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex items-center gap-0.5 border-b border-rule py-1 pr-1 pl-1">
          <Input value={q.label} onChange={(e) => update({ label: e.target.value })} placeholder={t.questionPlaceholder} aria-label={t.questionPlaceholder} maxLength={80} className="h-9 min-w-0 flex-1 border-transparent bg-transparent font-medium sm:h-8" />
          <Button variant="ghost" size="icon-sm" onClick={() => onChange(moveQuestion(all, q.id, -1))} disabled={index <= 0} aria-label={t.moveUp} title={t.moveUp}>
            <ArrowUp />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => onChange(moveQuestion(all, q.id, 1))} disabled={index >= siblings.length - 1} aria-label={t.moveDown} title={t.moveDown}>
            <ArrowDown />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onChange(removeBranch(all, q.id))}
            aria-label={children.length ? t.removeWithFollowUps : t.removeQuestion}
            title={children.length ? t.removeWithFollowUps : t.removeQuestion}
          >
            <Trash2 />
          </Button>
        </div>
        <div className="space-y-2 p-3">
          {q.answers.map((a, ai) => {
            const followUps = children.filter((c) => c.showIf?.answerId === a.id);
            return (
              <div key={a.id}>
                <div className="flex items-center gap-2">
                  <Input value={a.label} onChange={(e) => updateAnswer(ai, { label: e.target.value })} placeholder={t.answerPlaceholder} aria-label={t.answerPlaceholder} maxLength={60} className="h-9 min-w-0 flex-1 text-[0.8125rem] sm:h-8" />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => update({ answers: q.answers.filter((_, i) => i !== ai) })}
                    disabled={q.answers.length <= 2 || followUps.length > 0}
                    aria-label={t.removeAnswer}
                    title={followUps.length ? t.answerHasFollowUp : t.removeAnswer}
                  >
                    <X />
                  </Button>
                </div>
                {followUps.length > 0 && (
                  <p className="mt-1 flex items-center gap-1 text-meta text-fg-faint">
                    <CornerDownRight className="size-3" /> {followUps.map((c) => c.label || t.questionPlaceholder).join(", ")}
                  </p>
                )}
              </div>
            );
          })}
          <div className="flex flex-wrap gap-x-5">
            <Button variant="link" size="sm" className="h-8 px-0 text-[0.8125rem]" onClick={() => update({ answers: [...q.answers, emptyAnswer()] })}>
              <Plus className="!size-3.5" /> {t.addAnswer}
            </Button>
            <Button variant="link" size="sm" className="h-8 px-0 text-[0.8125rem]" onClick={() => onChange(addFollowUp(all, q))} title={t.addFollowUpHint}>
              <CornerDownRight className="!size-3.5" /> {t.addFollowUp}
            </Button>
          </div>
        </div>
      </div>
      {children.length > 0 && (
        <div className="mt-2 ml-3 space-y-2 border-l-2 border-rule pl-3 sm:ml-5 sm:pl-4">
          {children.map((c) => (
            <QuestionCard key={c.id} q={c} all={all} onChange={onChange} t={t} />
          ))}
        </div>
      )}
    </div>
  );
}

function QuestionsEditor({ classId, groups }: { classId: string; groups: ClassGroups }) {
  const t = useT().account.classGroups;
  const { toast } = useToast();
  const [open, setOpen] = useState(groups.questions.length === 0);
  const [questions, setQuestionsRaw] = useState<ClassQuestion[]>(() => treeOrder(groups.questions));
  const [welcome, setWelcome] = useState(groups.welcome ?? "");
  const [allowSkip, setAllowSkip] = useState(groups.allowSkip);
  const setQuestions = (next: ClassQuestion[]) => setQuestionsRaw(treeOrder(next));
  const save = useClassQuestionsAction(classId, () => api.updateGroups(classId, { allowSkip, welcome: welcome.trim() || null, questions }));
  const dirty = JSON.stringify(questions) !== JSON.stringify(treeOrder(groups.questions)) || (welcome.trim() || null) !== groups.welcome || allowSkip !== groups.allowSkip;
  const reset = () => {
    setQuestionsRaw(treeOrder(groups.questions));
    setWelcome(groups.welcome ?? "");
    setAllowSkip(groups.allowSkip);
  };

  return (
    <Section title={t.setup} open={open} onToggle={() => setOpen((o) => !o)} summary={dirty ? <span className="text-accent">{t.unsaved}</span> : t.questionsCount(groups.questions.length)}>
      <p className="text-[0.8125rem] text-fg-muted">{t.setupHint}</p>
      <p className="mt-1 mb-4 text-meta text-fg-faint">{t.followUpHint}</p>
      <div className="space-y-4">
        <div className="grid gap-4 @3xl:grid-cols-[1fr_18rem] @3xl:items-start">
          <div>
            <label className="text-[0.8125rem] font-medium text-fg" htmlFor="cg-welcome">
              {t.welcome}
            </label>
            <Textarea id="cg-welcome" value={welcome} onChange={(e) => setWelcome(e.target.value)} placeholder={t.welcomePlaceholder} rows={2} maxLength={1000} className="mt-1.5" />
          </div>
          <label className="flex cursor-pointer items-start gap-2.5 @3xl:mt-7">
            <Checkbox className="mt-0.5" checked={allowSkip} onCheckedChange={(v) => setAllowSkip(v === true)} />
            <span>
              <span className="block text-[0.8125rem] text-fg">{t.allowSkip}</span>
              <span className="block text-meta text-fg-muted">{t.allowSkipHint}</span>
            </span>
          </label>
        </div>

        <div className="space-y-3">
          {childQuestions(questions, null).map((q) => (
            <QuestionCard key={q.id} q={q} all={questions} onChange={setQuestions} t={t} />
          ))}
        </div>

        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 -mx-2 flex flex-wrap items-center gap-2 rounded-md bg-canvas/95 px-2 py-2 backdrop-blur lg:bottom-2">
          <Button variant="outline" size="sm" onClick={() => setQuestions([...questions, emptyQuestion()])}>
            <Plus /> {t.addQuestion}
          </Button>
          <span className="ml-auto flex gap-2">
            {dirty && (
              <Button variant="ghost" size="sm" onClick={reset} disabled={save.isPending}>
                {t.discard}
              </Button>
            )}
            <Button
              size="sm"
              disabled={save.isPending || !dirty}
              onClick={() =>
                save.mutate(undefined, {
                  onSuccess: () => toast({ title: t.saved }),
                  onError: (err) => toast({ title: t.couldNotSave, description: getErrorMessage(err), variant: "destructive" }),
                })
              }
            >
              {save.isPending ? t.saving : t.save}
            </Button>
          </span>
        </div>
      </div>
    </Section>
  );
}

function MembersGroups({
  classId,
  groups,
  open,
  onToggle,
  onlyMissing,
  setOnlyMissing,
}: {
  classId: string;
  groups: ClassGroups;
  open: boolean;
  onToggle: () => void;
  onlyMissing: boolean;
  setOnlyMissing: (v: boolean) => void;
}) {
  const t = useT().account.classGroups;
  const set = useClassQuestionsAction(classId, ({ userId, answers }: { userId: string; answers: Record<string, string> }) => api.setMemberAnswers(classId, userId, answers));
  if (!groups.memberAnswers || groups.questions.length === 0) return null;
  const questions = treeOrder(groups.questions);
  const rows = groups.memberAnswers.map((m) => {
    const shown = visibleQuestions(questions, m.answers);
    return { ...m, shown: new Set(shown.map((q) => q.id)), missing: shown.some((q) => !m.answers[q.id]) };
  });
  const answered = rows.filter((r) => !r.missing).length;
  const list = onlyMissing ? rows.filter((r) => r.missing) : rows;

  return (
    <Section title={t.membersGroups} open={open} onToggle={onToggle} summary={t.answeredCount(answered, rows.length)}>
      <label className="mb-3 flex w-fit cursor-pointer items-center gap-2 text-[0.8125rem] text-fg-muted">
        <Checkbox checked={onlyMissing} onCheckedChange={(v) => setOnlyMissing(v === true)} /> {t.onlyMissing}
      </label>
      {list.length === 0 ? (
        <p className="text-[0.8125rem] text-fg-faint">{t.everyoneAnswered}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[0.8125rem]">
            <thead>
              <tr className="border-b border-rule text-left text-meta text-fg-faint">
                <th className="sticky left-0 z-[1] bg-canvas py-1.5 pr-3 font-medium" />
                {questions.map((q) => (
                  <th key={q.id} className="whitespace-nowrap py-1.5 pr-3 font-medium">
                    {q.showIf && <CornerDownRight className="mr-1 inline size-3" />}
                    {q.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {list.map((m) => (
                <tr key={m.userId}>
                  <td className="sticky left-0 z-[1] max-w-40 truncate bg-canvas py-1 pr-3 text-fg">
                    {m.missing && <span aria-hidden className="mr-1.5 inline-block size-1.5 rounded-full bg-warn align-middle" />}
                    {m.name ?? m.email}
                  </td>
                  {questions.map((q) =>
                    // A follow-up this member isn't asked (Spanish group for someone in German) stays empty.
                    !m.shown.has(q.id) ? (
                      <td key={q.id} className="py-1 pr-3 pl-2 text-fg-faint">
                        –
                      </td>
                    ) : (
                      <td key={q.id} className="py-1 pr-3">
                        <Select value={m.answers[q.id] ?? ""} onValueChange={(v) => set.mutate({ userId: m.userId, answers: { ...m.answers, [q.id]: v } })}>
                          <SelectTrigger
                            className={cn("h-8 w-auto min-w-24 border-transparent bg-transparent px-2 text-[0.8125rem] hover:bg-tint sm:h-8", !m.answers[q.id] && "text-warn")}
                            aria-label={`${m.email}: ${q.label}`}
                          >
                            <SelectValue placeholder={t.notPicked} />
                          </SelectTrigger>
                          <SelectContent>
                            {q.answers.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export function ClassGroupsTab({ classId, isAdmin }: { classId: string; isAdmin: boolean }) {
  const t = useT().account.classGroups;
  const { data: groups, isLoading } = useClassQuestions(classId);
  const [membersOpen, setMembersOpen] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(false);
  if (isLoading || !groups) return <Skeleton className="h-32 w-full" />;

  function showWho() {
    setMembersOpen(true);
    setOnlyMissing(true);
    requestAnimationFrame(() => document.getElementById("cg-members")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <div className="space-y-6">
      <p className="max-w-[46rem] text-[0.8125rem] leading-relaxed text-fg-muted">{t.intro}</p>
      {isAdmin && (groups.unansweredMembers ?? 0) > 0 && groups.questions.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-warn/40 bg-warn/[0.06] px-4 py-2.5 text-[0.8125rem] text-fg" role="status">
          <AlertTriangle className="size-4 text-warn" />
          {t.unansweredMembers(groups.unansweredMembers!)}
          <button type="button" className="text-accent hover:underline" onClick={showWho}>
            {t.showWho}
          </button>
        </div>
      )}
      {(groups.questions.length > 0 || !isAdmin) && (
        <div className="max-w-[46rem]">
          <MyGroups classId={classId} groups={groups} />
          {groups.questions.length > 0 && <GroupMembersList groups={groups} />}
        </div>
      )}
      {isAdmin && (
        <div>
          <QuestionsEditor key={JSON.stringify(groups.questions) + groups.welcome + groups.allowSkip} classId={classId} groups={groups} />
          <div id="cg-members" className="scroll-mt-4">
            <MembersGroups
              classId={classId}
              groups={groups}
              open={membersOpen}
              onToggle={() => setMembersOpen((o) => !o)}
              onlyMissing={onlyMissing}
              setOnlyMissing={setOnlyMissing}
            />
          </div>
          <div className="border-t border-rule" />
        </div>
      )}
    </div>
  );
}
