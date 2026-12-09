import { AlertTriangle, ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, CornerDownRight, Plus, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useClassTimetable, useTimetableAction } from "@/hooks/useClassGroups";
import { useSetTimetableSource } from "@/hooks/useScheduleIntegration";
import { useToast } from "@/hooks/useToast";
import { useT } from "@/i18n";
import { relativeSyncTime } from "@/lib/date";
import {
  addFollowUp,
  answerNeedsLink,
  childQuestions,
  emptyAnswer,
  emptyQuestion,
  moveQuestion,
  removeBranch,
  suggestQuestions,
  treeOrder,
  visibleQuestions,
} from "@/lib/timetableGroups";
import { cn } from "@/lib/utils";
import type { ClassTimetable, TimetableAnswer, TimetableQuestion } from "@/types";
import { GroupQuestions } from "./GroupQuestions";

// The class page's Timetable tab. Everyone: their groups, whether they see this class's timetable,
// and adding their own EduPage link to help the class. The admin also: turning the shared timetable
// on or off, what needs their attention (groups people are in that no link covers, people who
// haven't answered), and, folded away until opened, the links, the groups found in them, the
// questions members answer and who is in which group (backend services/classTimetable.service.ts).

type T = ReturnType<typeof useT>["account"]["classTimetable"];

/** A titled part of the tab. Foldable ones show a one-line summary while closed. */
function Section({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary?: ReactNode;
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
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
      {(!foldable || open) && <div className={cn("pb-6", foldable ? "pl-5.5 pt-1" : "pt-0")}>{children}</div>}
    </section>
  );
}

function useFold(initial = false) {
  const [open, setOpen] = useState(initial);
  return { open, onToggle: () => setOpen((o) => !o), setOpen };
}

// ---- What everyone sees ----

function MyGroups({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const save = useTimetableAction(classId, (a: Record<string, string>) => api.setMyAnswers(classId, a));
  const source = useSetTimetableSource();
  const shown = visibleQuestions(treeOrder(timetable.questions), timetable.myAnswers);
  // A chosen answer that stands for no group yet: say why its lessons are missing.
  const missing = shown.some((q) => {
    const a = q.answers.find((x) => x.id === timetable.myAnswers[q.id]);
    return a && answerNeedsLink(a, timetable.questions);
  });
  return (
    <Section title={t.yourGroups}>
      <p className="mb-3 text-[0.8125rem] text-fg-muted">{t.yourGroupsHint}</p>
      {timetable.questions.length === 0 ? (
        <p className="text-[0.8125rem] text-fg-faint">{t.noQuestions}</p>
      ) : (
        <GroupQuestions compact questions={shown} value={timetable.myAnswers} onChange={(q, a) => save.mutate({ ...timetable.myAnswers, [q]: a })} disabled={save.isPending} />
      )}
      {missing && <p className="mt-3 text-meta text-fg-muted">{t.yourGroupNoLink}</p>}
      <InlineError className="mt-2">{save.error ? getErrorMessage(save.error, t.couldNotSave) : null}</InlineError>
      <p className="mt-4 text-meta text-fg-muted">
        {timetable.usingThis ? t.usingThis : timetable.prefersOwnLink ? t.prefersOwn : t.notReady}
        {timetable.prefersOwnLink && (
          <Button variant="link" size="sm" className="ml-1.5 h-auto p-0 text-meta" onClick={() => source.mutate(classId)} disabled={source.isPending}>
            {t.useThis}
          </Button>
        )}
      </p>
    </Section>
  );
}

function MyLink({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const [url, setUrl] = useState("");
  const add = useTimetableAction(classId, (input: { icsUrl?: string; fromSettings?: boolean }) => api.addTimetableLink(classId, input));
  const remove = useTimetableAction(classId, (id: string) => api.removeTimetableLink(classId, id));
  const mine = timetable.links.find((l) => l.mine);
  const full = timetable.linkCount >= timetable.maxLinks;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (url.trim()) add.mutate({ icsUrl: url.trim() }, { onSuccess: () => setUrl("") });
  }

  return (
    <Section title={t.yourLink}>
      <p className="mb-3 text-[0.8125rem] text-fg-muted">{t.yourLinkHint}</p>
      {mine ? (
        <div className="flex items-center justify-between gap-2 rounded-md bg-tint/50 px-3 py-2 text-[0.8125rem]">
          <span className="flex min-w-0 items-center gap-2 text-fg">
            <Check className="size-4 shrink-0 text-ok" />
            <span className="min-w-0">
              {t.yourLinkAdded}
              {mine.groups.length > 0 && <span className="block truncate text-meta text-fg-muted">{t.covers(mine.groups.join(", "))}</span>}
            </span>
          </span>
          <Button variant="ghost" size="sm" onClick={() => remove.mutate(mine.id)} disabled={remove.isPending}>
            {t.remove}
          </Button>
        </div>
      ) : (
        <>
          {/* The link you connected in Settings, without pasting it again (the server reads it; it never comes here). */}
          {timetable.hasSettingsLink && (
            <>
              <Button onClick={() => add.mutate({ fromSettings: true })} disabled={add.isPending || full}>
                {add.isPending ? t.adding : t.useSettingsLink}
              </Button>
              <p className="mt-3 mb-1.5 text-meta text-fg-faint">{t.orPaste}</p>
            </>
          )}
          <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t.linkPlaceholder} aria-label={t.linkPlaceholder} className="min-w-0 flex-1" inputMode="url" />
            <Button type="submit" variant={timetable.hasSettingsLink ? "outline" : "default"} disabled={!url.trim() || add.isPending || full}>
              {t.addLink}
            </Button>
          </form>
        </>
      )}
      <InlineError className="mt-2">{add.error ? getErrorMessage(add.error, t.couldNotAdd) : null}</InlineError>
    </Section>
  );
}

// ---- The admin's part ----

function Attention({ timetable, onShowWho }: { timetable: ClassTimetable; onShowWho: () => void }) {
  const t = useT().account.classTimetable;
  const a = timetable.attention;
  if (!a || (a.uncovered.length === 0 && a.unansweredMembers === 0)) return null;
  const labelOf = (qid: string, aid: string) => {
    const q = timetable.questions.find((x) => x.id === qid);
    return { q: q?.label ?? "", a: q?.answers.find((x) => x.id === aid)?.label ?? "" };
  };
  return (
    <div className="rounded-md border border-warn/40 bg-warn/[0.06] px-4 py-3" role="status">
      <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-fg">
        <AlertTriangle className="size-4 text-warn" /> {t.attention}
      </p>
      <ul className="mt-1.5 list-disc space-y-1 pl-10 text-[0.8125rem] text-fg-muted marker:text-fg-faint">
        {a.uncovered.map((u) => {
          const l = labelOf(u.questionId, u.answerId);
          return <li key={`${u.questionId}:${u.answerId}`}>{t.uncovered(l.q, l.a, u.members)}</li>;
        })}
        {a.unansweredMembers > 0 && (
          <li>
            {t.unansweredMembers(a.unansweredMembers)}{" "}
            <button type="button" className="text-accent hover:underline" onClick={onShowWho}>
              {t.showWho}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function Links({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const fold = useFold(timetable.linkCount === 0);
  const remove = useTimetableAction(classId, (id: string) => api.removeTimetableLink(classId, id));
  const add = useTimetableAction(classId, (input: { icsUrl: string; label: string }) => api.addTimetableLink(classId, input));
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const failing = timetable.links.filter((l) => l.lastError).length;
  return (
    <Section
      title={t.links}
      {...fold}
      summary={
        <>
          {t.linksCount(timetable.linkCount, timetable.maxLinks)}
          {failing > 0 && <span className="text-warn"> · {t.linkError}</span>}
        </>
      }
    >
      <p className="mb-3 text-[0.8125rem] text-fg-muted">{t.linksHint(timetable.linkCount, timetable.maxLinks)}</p>
      {timetable.links.length > 0 && (
        <ul className="divide-y divide-rule border-y border-rule">
          {timetable.links.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-[0.8125rem]">
              <span className="min-w-0">
                <span className="block truncate text-fg">{l.label ? t.linkOf(l.label) : t.addedBy(l.addedBy)}</span>
                <span className={cn("block truncate text-meta", l.lastError ? "text-warn" : "text-fg-muted")}>
                  {l.lastError ? t.linkError : l.groups.length ? t.covers(l.groups.join(", ")) : t.wholeClassOnly}
                </span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => remove.mutate(l.id)} disabled={remove.isPending}>
                {t.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {/* The admin can add classmates' links too (someone sent you theirs), each with a name. */}
      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim() && name.trim())
            add.mutate(
              { icsUrl: url.trim(), label: name.trim() },
              {
                onSuccess: () => {
                  setUrl("");
                  setName("");
                },
              }
            );
        }}
      >
        <p className="text-[0.8125rem] font-medium text-fg">{t.addClassmateLink}</p>
        <p className="mt-0.5 mb-2 text-meta text-fg-muted">{t.addClassmateHint}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.linkNamePlaceholder} aria-label={t.linkName} maxLength={60} className="sm:w-36" />
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t.linkPlaceholder} aria-label={t.linkPlaceholder} className="min-w-0 flex-1" inputMode="url" />
          <Button type="submit" variant="outline" disabled={!url.trim() || !name.trim() || add.isPending || timetable.linkCount >= timetable.maxLinks}>
            {add.isPending ? t.adding : t.addClassmateButton}
          </Button>
        </div>
        <InlineError className="mt-2">{add.error ? getErrorMessage(add.error, t.couldNotAdd) : null}</InlineError>
      </form>
    </Section>
  );
}

function GroupsFound({ timetable }: { timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const fold = useFold(false);
  const usedIn = new Map<string, string>();
  for (const q of timetable.questions) for (const a of q.answers) for (const g of a.groups) usedIn.set(g, t.inAnswer(q.label, a.label));
  const notUsed = timetable.groups.filter((g) => !usedIn.has(g.label)).length;
  return (
    <Section
      title={t.groupsFound}
      {...fold}
      summary={
        <>
          {t.groupsCount(timetable.groups.length)}
          {notUsed > 0 && <span className="text-warn"> · {t.notUsedCount(notUsed)}</span>}
        </>
      }
    >
      <p className="mb-3 text-[0.8125rem] text-fg-muted">{t.groupsHint}</p>
      {timetable.groups.length === 0 ? (
        <p className="text-[0.8125rem] text-fg-faint">{t.noGroups}</p>
      ) : (
        <ul className="divide-y divide-rule border-y border-rule">
          {timetable.groups.map((g) => (
            <li key={g.label} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-[0.8125rem]">
              <span className="text-fg">
                {g.label} <span className="text-fg-faint">· {g.subjects.join(", ")}</span>
              </span>
              <span className={cn("text-meta", usedIn.has(g.label) ? "text-fg-muted" : "text-warn")}>{usedIn.get(g.label) ?? t.notUsed}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Which EduPage groups an answer stands for: a compact menu instead of a row of checkboxes. */
type GroupInfo = ClassTimetable["groups"][number];

/** "J2 2. skupina" alone doesn't say it's German: the subjects it's in go with it ("NEJ"). */
function groupName(label: string, groups: GroupInfo[]) {
  const g = groups.find((x) => x.label === label);
  return g && g.subjects.length ? `${g.subjects.join(", ")} · ${label}` : label;
}

function GroupsPicker({ answer, groups, onChange, t }: { answer: TimetableAnswer; groups: GroupInfo[]; onChange: (groups: string[]) => void; t: T }) {
  if (groups.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-9 min-w-0 max-w-[45%] shrink items-center gap-1.5 rounded-md border border-rule-strong px-2.5 text-[0.8125rem] hover:bg-tint sm:h-8 sm:max-w-64",
            answer.groups.length ? "text-fg" : "text-fg-faint"
          )}
          aria-label={t.groupsOfAnswer}
          title={t.groupsOfAnswer}
        >
          <span className="truncate">{answer.groups.length ? answer.groups.map((g) => groupName(g, groups)).join(", ") : t.noGroupChosen}</span>
          <ChevronDown className="size-3.5 shrink-0 text-fg-faint" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
        {[...groups]
          .sort((a, b) => groupName(a.label, groups).localeCompare(groupName(b.label, groups)))
          .map(({ label: g, subjects }) => {
          const on = answer.groups.includes(g);
          return (
            <DropdownMenuItem
              key={g}
              onSelect={(e) => {
                e.preventDefault();
                onChange(on ? answer.groups.filter((x) => x !== g) : [...answer.groups, g]);
              }}
            >
              <Check className={cn(!on && "invisible")} />
              <span className="w-12 shrink-0 text-meta text-fg-muted">{subjects.join(", ")}</span> {g}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function QuestionCard({ q, all, groups, onChange, t }: { q: TimetableQuestion; all: TimetableQuestion[]; groups: GroupInfo[]; onChange: (next: TimetableQuestion[]) => void; t: T }) {
  const parent = q.showIf ? all.find((x) => x.id === q.showIf!.questionId) : undefined;
  const siblings = childQuestions(all, q.showIf?.questionId ?? null);
  const index = siblings.findIndex((x) => x.id === q.id);
  const children = childQuestions(all, q.id);
  const update = (patch: Partial<TimetableQuestion>) => onChange(all.map((x) => (x.id === q.id ? { ...x, ...patch } : x)));
  const updateAnswer = (ai: number, patch: Partial<TimetableAnswer>) => update({ answers: q.answers.map((a, i) => (i === ai ? { ...a, ...patch } : a)) });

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
            // A group in another subject than the rest of the question's groups ("NEJ" under English).
            const subjectsOf = (gs: string[]) => new Set(gs.flatMap((g) => groups.find((x) => x.label === g)?.subjects ?? []));
            const mineSubjects = subjectsOf(a.groups);
            const otherSubjects = subjectsOf(q.answers.filter((x) => x.id !== a.id).flatMap((x) => x.groups));
            const mismatch = mineSubjects.size > 0 && otherSubjects.size > 0 && ![...mineSubjects].some((x) => otherSubjects.has(x));
            return (
              <div key={a.id}>
                <div className="flex items-center gap-2">
                  <Input
                    value={a.label}
                    onChange={(e) => updateAnswer(ai, { label: e.target.value })}
                    placeholder={t.answerPlaceholder}
                    aria-label={t.answerPlaceholder}
                    maxLength={60}
                    className="h-9 min-w-0 flex-1 text-[0.8125rem] sm:h-8"
                  />
                  <GroupsPicker answer={a} groups={groups} onChange={(g) => updateAnswer(ai, { groups: g })} t={t} />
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
                {followUps.length > 0 ? (
                  <p className="mt-1 flex items-center gap-1 text-meta text-fg-faint">
                    <CornerDownRight className="size-3" /> {followUps.map((c) => c.label || t.questionPlaceholder).join(", ")}
                  </p>
                ) : (
                  a.label.trim() && answerNeedsLink(a, all) && <p className="mt-1 text-meta text-fg-faint">{t.noLinkYet}</p>
                )}
                {mismatch && (
                  <p className="mt-1 text-meta text-warn">{t.otherSubject([...mineSubjects].join(", "), [...otherSubjects].join(", "))}</p>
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
            <QuestionCard key={c.id} q={c} all={all} groups={groups} onChange={onChange} t={t} />
          ))}
        </div>
      )}
    </div>
  );
}

function QuestionsEditor({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const { toast } = useToast();
  const fold = useFold(timetable.questions.length === 0 && timetable.groups.length > 0);
  const [questions, setQuestionsRaw] = useState<TimetableQuestion[]>(() => treeOrder(timetable.questions));
  const [welcome, setWelcome] = useState(timetable.welcome ?? "");
  const [allowSkip, setAllowSkip] = useState(timetable.allowSkip);
  const setQuestions = (next: TimetableQuestion[]) => setQuestionsRaw(treeOrder(next));
  const save = useTimetableAction(classId, () => api.updateTimetable(classId, { enabled: timetable.enabled, allowSkip, welcome: welcome.trim() || null, questions }));
  const dirty =
    JSON.stringify(questions) !== JSON.stringify(treeOrder(timetable.questions)) || (welcome.trim() || null) !== timetable.welcome || allowSkip !== timetable.allowSkip;
  const reset = () => {
    setQuestionsRaw(treeOrder(timetable.questions));
    setWelcome(timetable.welcome ?? "");
    setAllowSkip(timetable.allowSkip);
  };

  return (
    <Section title={t.setup} {...fold} summary={dirty ? <span className="text-accent">{t.unsaved}</span> : t.questionsCount(timetable.questions.length)}>
      <p className="text-[0.8125rem] text-fg-muted">{t.setupHint}</p>
      <p className="mt-1 mb-4 text-meta text-fg-faint">{t.followUpHint}</p>
      <div className="space-y-4">
        <div className="grid gap-4 @3xl:grid-cols-[1fr_18rem] @3xl:items-start">
          <div>
            <label className="text-[0.8125rem] font-medium text-fg" htmlFor="tt-welcome">
              {t.welcome}
            </label>
            <Textarea id="tt-welcome" value={welcome} onChange={(e) => setWelcome(e.target.value)} placeholder={t.welcomePlaceholder} rows={2} maxLength={1000} className="mt-1.5" />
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
            <QuestionCard key={q.id} q={q} all={questions} groups={timetable.groups} onChange={setQuestions} t={t} />
          ))}
        </div>

        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 -mx-2 flex flex-wrap items-center gap-2 rounded-md bg-canvas/95 px-2 py-2 backdrop-blur lg:bottom-2">
          <Button variant="outline" size="sm" onClick={() => setQuestions([...questions, emptyQuestion()])}>
            <Plus /> {t.addQuestion}
          </Button>
          {timetable.groups.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setQuestions(suggestQuestions(timetable.groups, { otherGroup: t.otherGroup, language: t.suggestLanguage, groupOf: t.suggestGroupOf }))} title={t.suggestHint}>
              <Sparkles /> {t.suggest}
            </Button>
          )}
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

interface MembersFold {
  open: boolean;
  onToggle: () => void;
  onlyMissing: boolean;
  setOnlyMissing: (v: boolean) => void;
}

function MembersGroups({ classId, timetable, fold }: { classId: string; timetable: ClassTimetable; fold: MembersFold }) {
  const t = useT().account.classTimetable;
  const set = useTimetableAction(classId, ({ userId, answers }: { userId: string; answers: Record<string, string> }) => api.setMemberAnswers(classId, userId, answers));
  if (!timetable.memberAnswers || timetable.questions.length === 0) return null;
  const questions = treeOrder(timetable.questions);
  const rows = timetable.memberAnswers.map((m) => {
    const shown = visibleQuestions(questions, m.answers);
    return { ...m, shown: new Set(shown.map((q) => q.id)), missing: shown.some((q) => !m.answers[q.id]) };
  });
  const answered = rows.filter((r) => !r.missing).length;
  const list = fold.onlyMissing ? rows.filter((r) => r.missing) : rows;

  return (
    <Section title={t.membersGroups} open={fold.open} onToggle={fold.onToggle} summary={t.answeredCount(answered, rows.length)}>
      <label className="mb-3 flex w-fit cursor-pointer items-center gap-2 text-[0.8125rem] text-fg-muted">
        <Checkbox checked={fold.onlyMissing} onCheckedChange={(v) => fold.setOnlyMissing(v === true)} /> {t.onlyMissing}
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

function GroupLabel({ children }: { children: ReactNode }) {
  return <p className="group-label mb-1">{children}</p>;
}

export function ClassTimetableTab({ classId, isAdmin }: { classId: string; isAdmin: boolean }) {
  const t = useT().account.classTimetable;
  const { data: timetable, isLoading } = useClassTimetable(classId);
  const toggle = useTimetableAction(classId, (enabled: boolean) =>
    api.updateTimetable(classId, { enabled, allowSkip: timetable!.allowSkip, welcome: timetable!.welcome, questions: timetable!.questions })
  );
  const sync = useTimetableAction(classId, () => api.syncTimetable(classId));
  const membersFold = useFold(false);
  const [onlyMissing, setOnlyMissing] = useState(false);
  if (isLoading || !timetable) return <Skeleton className="h-32 w-full" />;

  function showWho() {
    membersFold.setOpen(true);
    setOnlyMissing(true);
    requestAnimationFrame(() => document.getElementById("tt-members")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <div className="space-y-6">
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-md border border-rule px-4 py-3">
          <div className="min-w-0 flex-1 basis-72">
            <p className="text-sm font-medium text-fg">{t.enable}</p>
            <p className="mt-0.5 text-meta leading-relaxed text-fg-muted">{timetable.enabled ? t.enableHint : t.offTextAdmin}</p>
          </div>
          {timetable.enabled && timetable.linkCount > 0 && (
            <div className="flex items-center gap-1 text-meta text-fg-muted">
              <span className={cn(timetable.syncStatus === "error" && "text-warn")}>{timetable.syncedAt ? t.synced(relativeSyncTime(timetable.syncedAt)) : t.notSynced}</span>
              <Button variant="ghost" size="icon-sm" onClick={() => sync.mutate(undefined)} disabled={sync.isPending} aria-label={t.syncNow} title={t.syncNow}>
                <RefreshCw className={cn(sync.isPending && "animate-spin")} />
              </Button>
            </div>
          )}
          <Segmented
            size="sm"
            label={t.enable}
            value={timetable.enabled ? "on" : "off"}
            onChange={(v) => toggle.mutate(v === "on")}
            options={[
              { value: "off", label: t.off, disabled: toggle.isPending },
              { value: "on", label: t.on, disabled: toggle.isPending },
            ]}
          />
        </div>
      )}

      {!timetable.enabled ? (
        !isAdmin && (
          <div>
            <p className="text-sm font-medium text-fg">{t.offTitle}</p>
            <p className="mt-1 text-[0.8125rem] text-fg-muted">{t.offText}</p>
          </div>
        )
      ) : (
        <>
          {isAdmin && <Attention timetable={timetable} onShowWho={showWho} />}
          <div>
            {isAdmin && <GroupLabel>{t.you}</GroupLabel>}
            <div className="grid gap-x-12 @4xl:grid-cols-2">
              <MyGroups classId={classId} timetable={timetable} />
              <MyLink classId={classId} timetable={timetable} />
            </div>
          </div>
          {isAdmin && (
            <div>
              <GroupLabel>{t.classSetup}</GroupLabel>
              <div className="grid gap-x-12 @4xl:grid-cols-2">
                <Links classId={classId} timetable={timetable} />
                <GroupsFound timetable={timetable} />
              </div>
              <QuestionsEditor key={JSON.stringify(timetable.questions) + timetable.welcome + timetable.allowSkip} classId={classId} timetable={timetable} />
              <div id="tt-members" className="scroll-mt-4">
                <MembersGroups classId={classId} timetable={timetable} fold={{ open: membersFold.open, onToggle: membersFold.onToggle, onlyMissing, setOnlyMissing }} />
              </div>
              <div className="border-t border-rule" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
