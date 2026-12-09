import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getErrorMessage } from "@/api/client";
import * as testsApi from "@/api/tests";
import { AiAllowance } from "@/components/ai-panel/AiAllowance";
import { Page, PageHeader, Section } from "@/components/layout/PageHeader";
import { InlineError } from "@/components/shared/EmptyState";
import { SubjectSwatch } from "@/components/shared/SubjectSwatch";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAiStatus } from "@/hooks/useAiStatus";
import { useNotes } from "@/hooks/useNotes";
import { audienceKey, useAllClassNotes, useAudiences, useMyClasses } from "@/hooks/useClassGroups";
import { useSubjects } from "@/hooks/useSubjects";
import { rememberWritingTest } from "@/hooks/useTestWritingWatcher";
import { QuestionMix } from "@/components/tests/QuestionMix";
import { TestTemplatePicker } from "@/components/tests/TestTemplatePicker";
import { dateLocale, useT } from "@/i18n";
import { formatDateShort } from "@/lib/date";
import { DIFFICULTY_LABELS, DURATIONS, LOGIC_LABELS, testTitle, THINKING_LABELS } from "@/lib/testLabels";
import { describePlan, MAX_QUESTIONS, testWritingCredits } from "@/lib/testPlan";
import { FRESHNESS } from "@/lib/freshness";

const MAX_NOTES = 15;

function SettingRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-2 py-5 @2xl:grid-cols-[11rem_minmax(0,1fr)]">
      <p className="pt-1.5 text-sm font-medium text-fg">{label}</p>
      <div className="min-w-0">
        {children}
        {hint && <p className="mt-2 text-meta text-fg-faint">{hint}</p>}
      </div>
    </div>
  );
}

export function NewTestPage() {
  const t = useT();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const aiEnabled = useAiStatus();
  const { data: ownNotes, isLoading: notesLoading } = useNotes();
  // Your classes' notes can be tested too (chosen by picking the class instead of a subject).
  const { data: myClasses } = useMyClasses();
  const activeClasses = (myClasses?.classes ?? []).filter((c) => !c.suspended);
  const classNoteQueries = useAllClassNotes(activeClasses.map((c) => c.id));
  const classNotes = activeClasses.flatMap((c, i) =>
    (classNoteQueries[i]?.data ?? []).filter((n) => !n.mine).map((n) => ({ id: n.id, title: n.title, date: n.date, subjectId: null as string | null, classId: c.id }))
  );
  const notes = useMemo(
    () => [...(ownNotes ?? []).map((n) => ({ id: n.id, title: n.title, date: n.date, subjectId: n.subjectId, classId: null as string | null })), ...classNotes],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ownNotes, JSON.stringify(classNotes.map((n) => n.id))]
  );
  const { data: subjects } = useSubjects();
  // Tests still being written (maybe started before leaving this page), so nobody starts a
  // second one thinking the first was lost.
  const { data: tests } = useQuery({
    queryKey: ["tests"],
    queryFn: testsApi.listTests,
    staleTime: FRESHNESS.tests,
    refetchInterval: (q) => (q.state.data?.some((t) => t.status === "generating") ? 4000 : false),
  });
  const writing = (tests || []).filter((t) => t.status === "generating");

  const initialIds = (params.get("noteIds") || "").split(",").filter(Boolean);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialIds));
  const [subjectFilter, setSubjectFilter] = useState<string>(params.get("subjectId") || "auto");
  const [query, setQuery] = useState("");

  const [difficulty, setDifficulty] = useState<testsApi.TestDifficulty>("medium");
  const [thinking, setThinking] = useState<testsApi.TestThinking>("understanding");
  const [logic, setLogic] = useState<testsApi.TestLogic>("medium");
  const [duration, setDuration] = useState<string>("45");
  const [instructions, setInstructions] = useState("");
  // Your own number of questions; null while it's worked out from the settings.
  const [totalOverride, setTotalOverride] = useState<number | null>(null);
  // How many questions are multiple choice; by default none, every answer is written.
  const [choiceWanted, setChoiceWanted] = useState(0);
  // Set once you change a setting by hand; until then a template may be applied automatically.
  const [touched, setTouched] = useState(false);
  const byHand =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setTouched(true);
      set(v);
    };
  const [title, setTitle] = useState("");
  const [shareWith, setShareWith] = useState<string>("none");
  // A class or one of its groups (e.g. only German group 1).
  const audiences = useAudiences();
  const shareAudience = audiences.find((a) => audienceKey(a) === shareWith) ?? null;
  // A class test on exactly these notes already exists: offered before writing the same one again.
  const selectedKey = [...selected].sort().join(",");
  const { data: matches } = useQuery({
    queryKey: ["class-matches", selectedKey],
    queryFn: () => testsApi.classTestsOnNotes(selectedKey.split(",")),
    enabled: selected.size > 0 && activeClasses.length > 0,
    staleTime: 30_000,
  });

  const subjectById = new Map((subjects || []).map((s) => [s.id, s]));
  // The subject the chosen notes share, if they share one: its template is offered first.
  const chosenSubjects = new Set((notes || []).filter((n) => selected.has(n.id)).map((n) => n.subjectId));
  const templateSubject = chosenSubjects.size === 1 ? [...chosenSubjects][0] : null;
  const baseSettings = { difficulty, thinking, logic, durationMinutes: Number(duration), questionCount: totalOverride, choiceQuestions: choiceWanted };
  const plan = describePlan(baseSettings);
  // The settings as they go to the server: only what differs from the defaults.
  const settings: testsApi.TestSettings = {
    difficulty,
    thinking,
    logic,
    durationMinutes: Number(duration),
    ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
    ...(totalOverride !== null ? { questionCount: plan.total } : {}),
    ...(plan.choice > 0 ? { choiceQuestions: plan.choice } : {}),
  };
  const credits = testWritingCredits(baseSettings, Math.max(1, selected.size));
  // Until the student picks a subject, show the subject of the preselected note (if any).
  const preselected = notes.find((n) => selected.has(n.id));
  const effectiveSubject =
    subjectFilter === "auto" ? (preselected?.classId ? `class:${preselected.classId}` : (preselected?.subjectId ?? "all")) : subjectFilter;

  const visibleNotes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const classFilter = effectiveSubject.startsWith("class:") ? effectiveSubject.slice(6) : null;
    return notes
      .filter((n) => (classFilter ? n.classId === classFilter : !n.classId && (effectiveSubject === "all" || n.subjectId === effectiveSubject)))
      .filter((n) => !needle || n.title.toLowerCase().includes(needle))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [notes, effectiveSubject, query]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_NOTES) next.add(id);
      return next;
    });
  }

  const allVisibleSelected = visibleNotes.length > 0 && visibleNotes.every((n) => selected.has(n.id));

  function toggleAllVisible() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleNotes.forEach((n) => next.delete(n.id));
      else for (const n of visibleNotes) if (next.size < MAX_NOTES) next.add(n.id);
      return next;
    });
  }

  const create = useMutation({
    mutationFn: () =>
      testsApi.createTest({
        noteIds: [...selected],
        ...(title.trim() ? { title: title.trim() } : {}),
        ...(shareAudience ? { shareWithClassId: shareAudience.classId, shareWithGroup: shareAudience.group } : {}),
        settings,
      }),
    onSuccess: (test) => {
      rememberWritingTest(test.id);
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      navigate(`/tests/${test.id}`);
    },
  });

  return (
    <Page>
      <PageHeader
        title={t.tests.newTest.title}
        description={t.tests.newTest.description}
      />

      {writing.length > 0 && (
        <div className="mb-8 border-l-2 border-accent py-1 pl-4" role="status">
          <p className="text-sm font-medium text-fg">{writing.length === 1 ? t.tests.newTest.writingOne : t.tests.newTest.writingMany(writing.length)}</p>
          <ul className="mt-1.5 space-y-1">
            {writing.map((w) => (
              <li key={w.id} className="text-[0.8125rem] text-fg-muted">
                <Link to={`/tests/${w.id}`} className="text-accent underline-offset-4 hover:underline">
                  {testTitle(w)}
                </Link>
                {w.generationStartedAt && (
                  <> · {t.tests.newTest.startedAgo(formatDistanceToNow(parseISO(w.generationStartedAt), { addSuffix: true, locale: dateLocale() }))}</>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-meta text-fg-faint">{t.tests.newTest.writingNote}</p>
        </div>
      )}

      {aiEnabled === false && (
        <InlineError className="mb-6">{t.tests.newTest.aiDisabled}</InlineError>
      )}

      <div className="space-y-12">
        <Section
          title={t.tests.newTest.material}
          description={selected.size > 0 ? t.tests.newTest.selectedCount(selected.size) : t.tests.newTest.chooseNotes}
        >
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Select value={effectiveSubject} onValueChange={setSubjectFilter}>
              <SelectTrigger className="sm:w-56" aria-label={t.tests.newTest.subject}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.tests.newTest.allSubjects}</SelectItem>
                {subjects?.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
                {activeClasses.map((c) => (
                  <SelectItem key={c.id} value={`class:${c.id}`}>
                    {t.tests.newTest.classOption(c.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-faint" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.tests.newTest.filterPlaceholder} aria-label={t.tests.newTest.filterLabel} className="pl-9" />
            </div>
          </div>

          {notesLoading ? (
            <div className="mt-4 space-y-3">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/5" />
            </div>
          ) : visibleNotes.length === 0 ? (
            <p className="py-4 text-sm text-fg-faint">{t.tests.newTest.noNotes}</p>
          ) : (
            <>
              <button type="button" onClick={toggleAllVisible} className="mt-4 text-[0.8125rem] text-accent underline-offset-4 hover:underline">
                {allVisibleSelected ? t.tests.newTest.deselect : t.tests.newTest.selectAll(visibleNotes.length)}
              </button>
              <ul className="mt-2 max-h-80 divide-y divide-rule overflow-y-auto border-y border-rule">
                {visibleNotes.map((n) => {
                  const subject = (n.subjectId ? subjectById.get(n.subjectId) : undefined);
                  return (
                    <li key={n.id}>
                      <label className="flex cursor-pointer items-center gap-3 py-2.5 pr-2">
                        <Checkbox checked={selected.has(n.id)} onCheckedChange={() => toggle(n.id)} disabled={!selected.has(n.id) && selected.size >= MAX_NOTES} />
                        <span className="min-w-0 flex-1 truncate font-serif text-[0.9375rem] text-fg">{n.title}</span>
                        {effectiveSubject === "all" && subject && <SubjectSwatch color={subject.color} />}
                        <span className="shrink-0 text-meta text-fg-faint tabular">{formatDateShort(n.date)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {selected.size >= MAX_NOTES && <p className="mt-2 text-meta text-warn">{t.tests.newTest.maxNotes(MAX_NOTES)}</p>}
            </>
          )}
        </Section>

        <Section title={t.tests.newTest.theTest} description={t.tests.newTest.theTestDescription}>
          <div className="divide-y divide-rule">
            <SettingRow label={t.tests.newTest.template}>
              <TestTemplatePicker
                settings={settings}
                onApply={(s) => {
                  setDifficulty(s.difficulty);
                  setThinking(s.thinking);
                  setLogic(s.logic);
                  setDuration(String(s.durationMinutes));
                  setInstructions(s.instructions ?? "");
                  setTotalOverride(s.questionCount ?? null);
                  setChoiceWanted(s.choiceQuestions ?? 0);
                }}
                subjectId={templateSubject}
                untouched={!touched}
              />
            </SettingRow>
            <SettingRow label={t.tests.newTest.difficulty}>
              <Segmented
                label={t.tests.newTest.difficulty}
                value={difficulty}
                onChange={byHand(setDifficulty)}
                options={(Object.keys(DIFFICULTY_LABELS) as testsApi.TestDifficulty[]).map((v) => ({ value: v, label: DIFFICULTY_LABELS[v] }))}
                className="w-full sm:w-auto"
              />
            </SettingRow>
            <SettingRow label={t.tests.newTest.thinking} hint={THINKING_LABELS[thinking].description}>
              <Segmented
                label={t.tests.newTest.thinking}
                value={thinking}
                onChange={byHand(setThinking)}
                options={(Object.keys(THINKING_LABELS) as testsApi.TestThinking[]).map((v) => ({ value: v, label: THINKING_LABELS[v].label }))}
                className="w-full sm:w-auto"
              />
            </SettingRow>
            <SettingRow label={t.tests.newTest.logic} hint={LOGIC_LABELS[logic].description}>
              <Segmented
                label={t.tests.newTest.logic}
                value={logic}
                onChange={byHand(setLogic)}
                options={(Object.keys(LOGIC_LABELS) as testsApi.TestLogic[]).map((v) => ({ value: v, label: LOGIC_LABELS[v].label }))}
                className="w-full sm:w-auto"
              />
            </SettingRow>
            <SettingRow label={t.tests.newTest.length} hint={t.tests.newTest.lengthHint}>
              <Segmented
                label={t.tests.newTest.length}
                value={duration}
                onChange={byHand(setDuration)}
                options={DURATIONS.map((d) => ({ value: String(d), label: t.common.minutesShort(d) }))}
                className="w-full sm:w-auto"
              />
            </SettingRow>
            <SettingRow label={t.tests.questions}>
              <QuestionMix
                total={plan.total}
                auto={plan.auto}
                overridden={totalOverride !== null}
                onTotalChange={(n) => {
                  setTouched(true);
                  setTotalOverride(n);
                  // Keep the multiple-choice part within the new total ("all" stays all).
                  setChoiceWanted((c) => (c >= plan.total ? MAX_QUESTIONS : Math.min(c, n ?? plan.auto)));
                }}
                choice={plan.choice}
                onChoiceChange={byHand(setChoiceWanted)}
                durationMinutes={Number(duration)}
                plannedMinutes={plan.minutes}
              />
            </SettingRow>
            <SettingRow label={t.tests.newTest.aiNotes} hint={t.tests.newTest.aiNotesHint}>
              <Textarea
                value={instructions}
                onChange={(e) => byHand(setInstructions)(e.target.value)}
                maxLength={3000}
                rows={4}
                placeholder={t.tests.newTest.aiNotesPlaceholder}
              />
            </SettingRow>
            <SettingRow label={t.tests.newTest.titleLabel}>
              <Field label={t.tests.newTest.titleLabel} className="[&>label]:sr-only">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={t.tests.newTest.titlePlaceholder} />
              </Field>
            </SettingRow>
          </div>
        </Section>

        {matches && matches.length > 0 && (
          <div className="rounded-md border border-rule bg-tint/40 px-4 py-3">
            <p className="text-sm font-medium text-fg">{matches.length === 1 ? t.tests.newTest.matchOne : t.tests.newTest.matchMany}</p>
            <p className="mt-0.5 text-[0.8125rem] text-fg-muted">{t.tests.newTest.matchHint}</p>
            <ul className="mt-2 divide-y divide-rule">
              {matches.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-[0.875rem] text-fg">{m.title || t.tests.newTest.matchFallbackTitle}</span>
                    <span className="block truncate text-meta text-fg-muted">
                      {m.classes.join(", ")} · {m.mine ? t.tests.newTest.yours : t.tests.newTest.byAuthor(m.authorName)} · {t.tests.questionsMinutes(m.questionCount, m.estimatedMinutes)}
                    </span>
                  </span>
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/tests/${m.id}`}>{t.tests.newTest.takeIt}</Link>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-rule pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0" aria-live="polite">
            <p className="text-sm text-fg">
              <span className="font-medium tabular">{t.tests.newTest.summaryQuestions(plan.total)}</span>
              <span className="text-fg-muted tabular">
                {" "}
                {t.tests.newTest.summaryMeta(Math.max(Number(duration), Math.round(plan.minutes)), plan.points)}
              </span>
            </p>
            <p className="mt-0.5 text-[0.8125rem] text-fg-muted">
              {plan.choice === 0
                ? t.tests.newTest.allWritten
                : plan.written === 0
                  ? t.tests.newTest.allChoice
                  : t.tests.newTest.mixed(plan.written, plan.choice)}
              {" · "}
              {plan.parts.join(", ")}
            </p>
            <p className="mt-0.5 text-meta text-fg-faint">
              {plan.problems > 0 ? t.tests.newTest.problems(plan.problems) : ""}
              {t.tests.newTest.pointsFollow}
            </p>
            {aiEnabled !== false && (
              <AiAllowance
                cost={credits}
                costHint={t.tests.newTest.costHint}
                className="mt-1 block"
              />
            )}
            <InlineError className="mt-2">{create.error ? getErrorMessage(create.error, t.tests.newTest.createError) : null}</InlineError>
            {activeClasses.length > 0 && (
              <div className="mt-3 flex items-center gap-2">
                <span className="text-[0.8125rem] text-fg-muted">{t.tests.newTest.shareWith}</span>
                <Select value={shareWith} onValueChange={setShareWith}>
                  <SelectTrigger className="h-8 w-auto gap-1.5 text-[0.8125rem] sm:h-8" aria-label={t.tests.newTest.shareLabel}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t.tests.newTest.nobody}</SelectItem>
                    {audiences.map((a) => (
                      <SelectItem key={audienceKey(a)} value={audienceKey(a)}>
                        {a.group ? (
                          <span className="pl-3">
                            <span className="text-fg-faint">{a.className} · </span>
                            {a.groupName}
                          </span>
                        ) : (
                          a.className
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <Button size="lg" onClick={() => create.mutate()} disabled={selected.size === 0 || aiEnabled === false || create.isPending} className="sm:ml-auto">
            {create.isPending ? t.tests.starting : t.tests.newTest.create}
          </Button>
        </div>
      </div>
    </Page>
  );
}
