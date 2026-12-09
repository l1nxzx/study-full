import { Plus, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useClassTimetable, useTimetableAction } from "@/hooks/useClassGroups";
import { useSetTimetableSource } from "@/hooks/useScheduleIntegration";
import { useToast } from "@/hooks/useToast";
import { useT } from "@/i18n";
import { relativeSyncTime } from "@/lib/date";
import { answerNeedsLink, emptyAnswer, emptyQuestion, suggestQuestions, visibleQuestions } from "@/lib/timetableGroups";
import { cn } from "@/lib/utils";
import type { ClassTimetable, TimetableQuestion } from "@/types";
import { GroupQuestions } from "./GroupQuestions";

// The class page's Timetable tab. Everyone: their groups, whether they see this class's timetable,
// and adding their own EduPage link to help the class. The admin also: turning the shared timetable
// on or off, the links and the groups found in them, the questions members answer, and who is in
// which group (backend services/classTimetable.service.ts).

function Heading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-3">
      <h2 className="section-title">{title}</h2>
      {hint && <p className="mt-1 text-[0.8125rem] leading-relaxed text-fg-muted">{hint}</p>}
    </div>
  );
}

function MyLink({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const [url, setUrl] = useState("");
  const add = useTimetableAction(classId, (u: string) => api.addTimetableLink(classId, u));
  const remove = useTimetableAction(classId, (id: string) => api.removeTimetableLink(classId, id));
  const mine = timetable.links.find((l) => l.mine);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (url.trim()) add.mutate(url.trim(), { onSuccess: () => setUrl("") });
  }

  return (
    <section>
      <Heading title={t.yourLink} hint={t.yourLinkHint} />
      {mine ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[0.8125rem]">
          <span className="text-fg">
            {t.yourLinkAdded}
            {mine.groups.length > 0 && <span className="text-fg-muted"> {t.covers(mine.groups.join(", "))}</span>}
          </span>
          <Button variant="ghost" size="sm" onClick={() => remove.mutate(mine.id)} disabled={remove.isPending}>
            {t.remove}
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t.linkPlaceholder} aria-label={t.linkPlaceholder} className="min-w-0 flex-1" inputMode="url" />
          <Button type="submit" disabled={!url.trim() || add.isPending || timetable.linkCount >= timetable.maxLinks}>
            {add.isPending ? t.adding : t.addLink}
          </Button>
        </form>
      )}
      <InlineError className="mt-2">{add.error ? getErrorMessage(add.error, t.couldNotAdd) : null}</InlineError>
    </section>
  );
}

function MyGroups({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const save = useTimetableAction(classId, (a: Record<string, string>) => api.setMyAnswers(classId, a));
  const source = useSetTimetableSource();
  const shown = visibleQuestions(timetable.questions, timetable.myAnswers);
  // A chosen answer that stands for no group yet: say why its lessons are missing.
  const missing = shown.some((q) => {
    const a = q.answers.find((x) => x.id === timetable.myAnswers[q.id]);
    return a && answerNeedsLink(a, timetable.questions);
  });
  return (
    <section>
      <Heading title={t.yourGroups} hint={t.yourGroupsHint} />
      {timetable.questions.length === 0 ? (
        <p className="text-[0.8125rem] text-fg-faint">{t.noQuestions}</p>
      ) : (
        <GroupQuestions questions={shown} value={timetable.myAnswers} onChange={(q, a) => save.mutate({ ...timetable.myAnswers, [q]: a })} disabled={save.isPending} />
      )}
      {missing && <p className="mt-2 text-meta text-fg-muted">{t.yourGroupNoLink}</p>}
      <InlineError className="mt-2">{save.error ? getErrorMessage(save.error, t.couldNotSave) : null}</InlineError>
      <p className="mt-4 text-[0.8125rem] text-fg-muted">
        {timetable.usingThis ? t.usingThis : timetable.prefersOwnLink ? t.prefersOwn : t.notReady}
        {timetable.prefersOwnLink && (
          <Button variant="link" size="sm" className="ml-1.5 text-[0.8125rem]" onClick={() => source.mutate(classId)} disabled={source.isPending}>
            {t.useThis}
          </Button>
        )}
      </p>
    </section>
  );
}

function QuestionsEditor({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const { toast } = useToast();
  const [questions, setQuestions] = useState<TimetableQuestion[]>(timetable.questions);
  const [welcome, setWelcome] = useState(timetable.welcome ?? "");
  const [allowSkip, setAllowSkip] = useState(timetable.allowSkip);
  const save = useTimetableAction(classId, () =>
    api.updateTimetable(classId, { enabled: timetable.enabled, allowSkip, welcome: welcome.trim() || null, questions })
  );
  const groupLabels = timetable.groups.map((g) => g.label);

  const updateQuestion = (qi: number, patch: Partial<TimetableQuestion>) => setQuestions((qs) => qs.map((q, i) => (i === qi ? { ...q, ...patch } : q)));
  // Removing a question or an answer also drops the follow-ups that depended on it.
  const dropDependents = (qs: TimetableQuestion[], gone: (c: NonNullable<TimetableQuestion["showIf"]>) => boolean) =>
    qs.map((q) => (q.showIf && gone(q.showIf) ? { ...q, showIf: null } : q));
  const removeQuestion = (qi: number) => {
    const id = questions[qi].id;
    setQuestions((qs) => dropDependents(qs.filter((_, i) => i !== qi), (c) => c.questionId === id));
  };
  const removeAnswer = (qi: number, ai: number) => {
    const q = questions[qi];
    const id = q.answers[ai].id;
    setQuestions((qs) => dropDependents(qs.map((x, i) => (i === qi ? { ...x, answers: x.answers.filter((_, j) => j !== ai) } : x)), (c) => c.answerId === id));
  };
  const updateAnswer = (qi: number, ai: number, patch: Partial<TimetableQuestion["answers"][number]>) =>
    updateQuestion(qi, { answers: questions[qi].answers.map((a, i) => (i === ai ? { ...a, ...patch } : a)) });

  return (
    <section>
      <Heading title={t.setup} hint={t.setupHint} />
      <p className="-mt-1 mb-3 text-meta leading-relaxed text-fg-muted">{t.followUpHint}</p>
      <div className="space-y-4">
        <div>
          <label className="text-[0.8125rem] font-medium text-fg" htmlFor="tt-welcome">
            {t.welcome}
          </label>
          <Textarea id="tt-welcome" value={welcome} onChange={(e) => setWelcome(e.target.value)} placeholder={t.welcomePlaceholder} rows={2} maxLength={1000} className="mt-1.5" />
        </div>
        <label className="flex cursor-pointer items-start gap-2.5">
          <Checkbox className="mt-0.5" checked={allowSkip} onCheckedChange={(v) => setAllowSkip(v === true)} />
          <span>
            <span className="block text-[0.8125rem] text-fg">{t.allowSkip}</span>
            <span className="block text-meta text-fg-muted">{t.allowSkipHint}</span>
          </span>
        </label>

        {questions.map((q, qi) => (
          <div key={q.id} className="rounded-md border border-rule p-3">
            <div className="flex items-center gap-2">
              <Input value={q.label} onChange={(e) => updateQuestion(qi, { label: e.target.value })} placeholder={t.questionPlaceholder} aria-label={t.questionPlaceholder} maxLength={80} className="font-medium" />
              <Button variant="ghost" size="icon-sm" onClick={() => removeQuestion(qi)} aria-label={t.removeQuestion} title={t.removeQuestion}>
                <Trash2 />
              </Button>
            </div>
            {qi > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-meta text-fg-muted">
                <span>{t.askIf}</span>
                <Select
                  value={q.showIf ? `${q.showIf.questionId}:${q.showIf.answerId}` : "always"}
                  onValueChange={(v) => {
                    if (v === "always") return updateQuestion(qi, { showIf: null });
                    const [questionId, answerId] = v.split(":");
                    updateQuestion(qi, { showIf: { questionId, answerId } });
                  }}
                >
                  <SelectTrigger className="h-8 w-auto max-w-full min-w-0 text-[0.8125rem] sm:h-8" aria-label={t.askIf}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="always">{t.always}</SelectItem>
                    {questions.slice(0, qi).flatMap((p) =>
                      p.answers.map((a) => (
                        <SelectItem key={`${p.id}:${a.id}`} value={`${p.id}:${a.id}`}>
                          {t.askIfAnswer(p.label || t.questionPlaceholder, a.label || t.answerPlaceholder)}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="mt-3 space-y-3 pl-3">
              {q.answers.map((a, ai) => (
                <div key={a.id}>
                  <div className="flex items-center gap-2">
                    <Input value={a.label} onChange={(e) => updateAnswer(qi, ai, { label: e.target.value })} placeholder={t.answerPlaceholder} aria-label={t.answerPlaceholder} maxLength={60} className="h-9 text-[0.8125rem] sm:h-8" />
                    {q.answers.length > 2 && (
                      <Button variant="ghost" size="icon-sm" onClick={() => removeAnswer(qi, ai)} aria-label={t.removeAnswer} title={t.removeAnswer}>
                        <X />
                      </Button>
                    )}
                  </div>
                  {a.label.trim() && answerNeedsLink(a, questions) && <p className="mt-1 text-meta text-fg-faint">{t.noLinkYet}</p>}
                  {groupLabels.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
                      {groupLabels.map((g) => (
                        <label key={g} className="flex cursor-pointer items-center gap-1.5 text-meta text-fg-muted">
                          <Checkbox
                            checked={a.groups.includes(g)}
                            onCheckedChange={(v) => updateAnswer(qi, ai, { groups: v === true ? [...a.groups, g] : a.groups.filter((x) => x !== g) })}
                          />
                          {g}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <Button variant="link" size="sm" className="text-[0.8125rem]" onClick={() => updateQuestion(qi, { answers: [...q.answers, emptyAnswer()] })}>
                <Plus className="!size-3.5" /> {t.addAnswer}
              </Button>
            </div>
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setQuestions((qs) => [...qs, emptyQuestion()])}>
            <Plus /> {t.addQuestion}
          </Button>
          {timetable.groups.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setQuestions(suggestQuestions(timetable.groups, t.otherGroup))} title={t.suggestHint}>
              <Sparkles /> {t.suggest}
            </Button>
          )}
          <Button
            size="sm"
            className="ml-auto"
            disabled={save.isPending}
            onClick={() =>
              save.mutate(undefined, {
                onSuccess: () => toast({ title: t.saved }),
                onError: (err) => toast({ title: t.couldNotSave, description: getErrorMessage(err), variant: "destructive" }),
              })
            }
          >
            {save.isPending ? t.saving : t.save}
          </Button>
        </div>
      </div>
    </section>
  );
}

function AdminLinks({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const sync = useTimetableAction(classId, () => api.syncTimetable(classId));
  const remove = useTimetableAction(classId, (id: string) => api.removeTimetableLink(classId, id));
  const usedIn = new Map<string, string>();
  for (const q of timetable.questions) for (const a of q.answers) for (const g of a.groups) usedIn.set(g, t.inAnswer(q.label, a.label));

  return (
    <>
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="section-title">{t.links}</h2>
            <p className="mt-1 text-[0.8125rem] text-fg-muted">{t.linksHint(timetable.linkCount, timetable.maxLinks)}</p>
          </div>
          {timetable.linkCount > 0 && (
            <Button variant="outline" size="sm" onClick={() => sync.mutate(undefined)} disabled={sync.isPending}>
              <RefreshCw /> {sync.isPending ? t.syncing : t.syncNow}
            </Button>
          )}
        </div>
        {timetable.links.length > 0 && (
          <ul className="divide-y divide-rule border-y border-rule">
            {timetable.links.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 py-2 text-[0.8125rem]">
                <span className="min-w-0">
                  <span className="block truncate text-fg">{t.addedBy(l.addedBy)}</span>
                  <span className={cn("block text-meta", l.lastError ? "text-warn" : "text-fg-muted")}>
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
        <p className="mt-2 text-meta text-fg-faint">{timetable.syncedAt ? t.synced(relativeSyncTime(timetable.syncedAt)) : t.notSynced}</p>
      </section>

      <section>
        <Heading title={t.groupsFound} hint={t.groupsHint} />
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
      </section>
    </>
  );
}

function MembersGroups({ classId, timetable }: { classId: string; timetable: ClassTimetable }) {
  const t = useT().account.classTimetable;
  const set = useTimetableAction(classId, ({ userId, answers }: { userId: string; answers: Record<string, string> }) => api.setMemberAnswers(classId, userId, answers));
  if (!timetable.memberAnswers || timetable.questions.length === 0) return null;
  return (
    <section>
      <Heading title={t.membersGroups} />
      <div className="overflow-x-auto">
        <table className="w-full text-[0.8125rem]">
          <thead>
            <tr className="border-b border-rule text-left text-meta text-fg-faint">
              <th className="py-1.5 pr-3 font-medium" />
              {timetable.questions.map((q) => (
                <th key={q.id} className="py-1.5 pr-3 font-medium">
                  {q.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {timetable.memberAnswers.map((m) => (
              <tr key={m.userId}>
                <td className="max-w-40 truncate py-1 pr-3 text-fg">{m.name ?? m.email}</td>
                {timetable.questions.map((q) => {
                  // A follow-up this member isn't asked (Spanish group for someone in German) stays empty.
                  if (!visibleQuestions(timetable.questions, m.answers).some((x) => x.id === q.id))
                    return (
                      <td key={q.id} className="py-1 pr-3 pl-2 text-fg-faint">
                        –
                      </td>
                    );
                  return (
                  <td key={q.id} className="py-1 pr-3">
                    <Select value={m.answers[q.id] ?? ""} onValueChange={(v) => set.mutate({ userId: m.userId, answers: { ...m.answers, [q.id]: v } })}>
                      <SelectTrigger className={cn("h-8 w-auto min-w-24 border-transparent bg-transparent px-2 text-[0.8125rem] hover:bg-tint sm:h-8", !m.answers[q.id] && "text-fg-faint")} aria-label={`${m.email}: ${q.label}`}>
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
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ClassTimetableTab({ classId, isAdmin }: { classId: string; isAdmin: boolean }) {
  const t = useT().account.classTimetable;
  const { data: timetable, isLoading } = useClassTimetable(classId);
  const toggle = useTimetableAction(classId, (enabled: boolean) =>
    api.updateTimetable(classId, { enabled, allowSkip: timetable!.allowSkip, welcome: timetable!.welcome, questions: timetable!.questions })
  );
  if (isLoading || !timetable) return <Skeleton className="h-32 w-full" />;

  return (
    <div className="max-w-2xl space-y-10">
      {isAdmin && (
        <label className="flex cursor-pointer items-start gap-3">
          <Checkbox className="mt-0.5" checked={timetable.enabled} onCheckedChange={(v) => toggle.mutate(v === true)} disabled={toggle.isPending} />
          <span>
            <span className="block text-sm font-medium text-fg">{t.enable}</span>
            <span className="block text-[0.8125rem] leading-relaxed text-fg-muted">{t.enableHint}</span>
          </span>
        </label>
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
          <MyGroups classId={classId} timetable={timetable} />
          <MyLink classId={classId} timetable={timetable} />
          {isAdmin && <AdminLinks classId={classId} timetable={timetable} />}
          {isAdmin && <QuestionsEditor key={JSON.stringify(timetable.questions)} classId={classId} timetable={timetable} />}
          {isAdmin && <MembersGroups classId={classId} timetable={timetable} />}
        </>
      )}
      {isAdmin && !timetable.enabled && <p className="text-[0.8125rem] text-fg-muted">{t.offTextAdmin}</p>}
    </div>
  );
}
