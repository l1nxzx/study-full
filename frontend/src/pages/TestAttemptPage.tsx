import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Check, ChevronDown, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { apiClient, getErrorMessage, TOKEN_STORAGE_KEY } from "@/api/client";
import * as testsApi from "@/api/tests";
import { AiAllowance } from "@/components/ai-panel/AiAllowance";
import { Page } from "@/components/layout/PageHeader";
import { InlineMarkdown } from "@/components/notes/InlineMarkdown";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { MoreMenu } from "@/components/shared/MoreMenu";
import { useRemoveAttempt } from "@/components/tests/useRemoveAttempt";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton, SkeletonLines } from "@/components/ui/skeleton";
import { usePauseRefresh } from "@/hooks/usePauseRefresh";
import { useT } from "@/i18n";
import { setActivityHint } from "@/lib/activity";
import { clearBackup, readBackup, writeBackup } from "@/lib/testAttemptBackup";
import { formatClock, formatDuration, formatPoints, scoreTone } from "@/lib/testLabels";
import { gradingCredits } from "@/lib/testPlan";
import { cn } from "@/lib/utils";

type Answers = Record<string, string>;
type SaveState = "saved" | "saving" | "unsaved" | "offline";

const toneText = { ok: "text-ok", warn: "text-warn", bad: "text-bad" } as const;
const toneBorder = { ok: "border-ok", warn: "border-warn", bad: "border-bad" } as const;

// A textarea that grows with what you write, so a long answer never hides in a scroll box.
function AnswerField({ value, onChange, label, disabled }: { value: string; onChange: (v: string) => void; label: string; disabled?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, 112)}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      aria-label={label}
      placeholder={t.tests.attempt.answerPlaceholder}
      spellCheck
      className="block min-h-28 w-full resize-none overflow-hidden rounded-md border border-rule-strong bg-canvas px-4 py-3 font-serif text-[1rem] leading-[1.7] text-fg transition-colors placeholder:text-fg-faint hover:border-fg-faint/60 focus-visible:border-accent focus-visible:outline-none disabled:opacity-60"
    />
  );
}

const LETTERS = ["A", "B", "C", "D"] as const;

const isChoice = (q: testsApi.TestQuestion) => q.format === "choice" && (q.options?.length ?? 0) > 0;

// The four options of a multiple-choice question. Picking one stores its letter; picking it again clears it.
function ChoiceField({
  options,
  value,
  onChange,
  label,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="space-y-1.5">
      {options.map((option, i) => {
        const letter = LETTERS[i]!;
        const picked = value === letter;
        return (
          <button
            key={letter}
            type="button"
            role="radio"
            aria-checked={picked}
            onClick={() => onChange(picked ? "" : letter)}
            className={cn(
              "flex w-full items-baseline gap-3 rounded-md border px-3.5 py-2.5 text-left transition-colors",
              picked ? "border-accent bg-accent/12" : "border-rule-strong hover:border-fg-faint/60 hover:bg-tint"
            )}
          >
            <span
              className={cn(
                "flex size-6 shrink-0 translate-y-0.5 items-center justify-center rounded-full border text-meta font-medium tabular",
                picked ? "border-accent bg-accent text-on-accent" : "border-rule-strong text-fg-muted"
              )}
            >
              {letter}
            </span>
            <InlineMarkdown className="min-w-0 flex-1 font-serif text-[1rem] leading-relaxed text-fg" content={option} />
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Taking the test

function TakeTest({ attempt, onSubmitted }: { attempt: testsApi.TestAttempt; onSubmitted: (a: testsApi.TestAttempt) => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const questions = attempt.test.questions;

  // Start from whichever copy is newer: the server's, or a local backup written while offline.
  // Time spent never goes backwards: the larger of the server's and this device's count wins.
  const [initial] = useState(() => {
    const backup = readBackup(attempt.id);
    const serverTime = Date.parse(attempt.updatedAt);
    const elapsed = Math.max(backup?.elapsed ?? 0, attempt.elapsedSeconds);
    if (backup && backup.savedAt > serverTime && JSON.stringify(backup.answers) !== JSON.stringify(attempt.answers)) {
      return { answers: backup.answers, elapsed, fromBackup: true };
    }
    return { answers: attempt.answers, elapsed, fromBackup: false };
  });

  const [answers, setAnswers] = useState<Answers>(initial.answers);
  const [elapsed, setElapsed] = useState(initial.elapsed);
  const [saveState, setSaveState] = useState<SaveState>(initial.fromBackup ? "unsaved" : "saved");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const lastSavedJson = useRef(initial.fromBackup ? "" : JSON.stringify(attempt.answers));
  const lastSentElapsed = useRef(attempt.elapsedSeconds);
  const handedIn = useRef(false);
  const cancelTry = useRemoveAttempt(attempt, () => {
    // Nothing more to save: stop the page from writing the deleted try back.
    handedIn.current = true;
    clearBackup(attempt.id);
    navigate(`/tests/${attempt.testId}`);
  });
  const answersRef = useRef(answers);
  const elapsedRef = useRef(elapsed);
  answersRef.current = answers;
  elapsedRef.current = elapsed;

  // The clock runs while this try is open in front of you. Every few seconds the count goes to
  // this device's backup, so leaving the page (or the app being killed) loses at most that much.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setElapsed((e) => e + 1);
      if ((elapsedRef.current + 1) % 5 === 0) {
        writeBackup(attempt.id, { answers: answersRef.current, elapsed: elapsedRef.current + 1, savedAt: Date.now() });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [attempt.id]);

  const save = useCallback(async () => {
    const json = JSON.stringify(answersRef.current);
    setSaveState("saving");
    try {
      const sentElapsed = elapsedRef.current;
      await testsApi.saveAnswers(attempt.id, answersRef.current, sentElapsed);
      lastSavedJson.current = json;
      lastSentElapsed.current = Math.max(lastSentElapsed.current, sentElapsed);
      setSaveState(JSON.stringify(answersRef.current) === json ? "saved" : "unsaved");
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        // Handed in from another tab or device.
        queryClient.invalidateQueries({ queryKey: ["test-attempts", attempt.id] });
        return;
      }
      setSaveState("offline");
    }
  }, [attempt.id, queryClient]);

  // Save shortly after you stop typing; keep a local copy at every keystroke.
  useEffect(() => {
    writeBackup(attempt.id, { answers, elapsed: elapsedRef.current, savedAt: Date.now() });
    if (JSON.stringify(answers) === lastSavedJson.current) return;
    setSaveState((s) => (s === "offline" ? s : "unsaved"));
    const timer = setTimeout(save, 1200);
    return () => clearTimeout(timer);
  }, [answers, attempt.id, save, retryTick]);

  // Offline: keep retrying in the background.
  useEffect(() => {
    if (saveState !== "offline") return;
    const timer = setTimeout(() => setRetryTick((t) => t + 1), 8000);
    return () => clearTimeout(timer);
  }, [saveState, retryTick]);

  // Keep the time on the server current even while just thinking, so another device (or a
  // cleared browser) sees it too.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== "visible" || elapsedRef.current - lastSentElapsed.current < 10) return;
      const sentElapsed = elapsedRef.current;
      void testsApi
        .saveAnswers(attempt.id, answersRef.current, sentElapsed)
        .then(() => (lastSentElapsed.current = Math.max(lastSentElapsed.current, sentElapsed)))
        .catch(() => undefined);
    }, 15_000);
    return () => clearInterval(id);
  }, [attempt.id]);

  // Leaving the page (another page of the app, closing the tab, switching apps on a phone): send
  // unsaved answers and the time spent with a request that outlives the page, and update the
  // cached copy so coming back starts from here, not from when the page was opened.
  useEffect(() => {
    function flush() {
      if (handedIn.current) return;
      writeBackup(attempt.id, { answers: answersRef.current, elapsed: elapsedRef.current, savedAt: Date.now() });
      queryClient.setQueryData<testsApi.TestAttempt>(["test-attempts", attempt.id], (old) =>
        old && old.status === "in_progress" ? { ...old, answers: answersRef.current, elapsedSeconds: elapsedRef.current } : old
      );
      const answersChanged = JSON.stringify(answersRef.current) !== lastSavedJson.current;
      if (!answersChanged && elapsedRef.current === lastSentElapsed.current) return;
      lastSentElapsed.current = elapsedRef.current;
      const token = localStorage.getItem(TOKEN_STORAGE_KEY);
      void fetch(`${apiClient.defaults.baseURL}/test-attempts/${attempt.id}`, {
        method: "PATCH",
        keepalive: true,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ answers: answersRef.current, elapsedSeconds: elapsedRef.current }),
      }).catch(() => undefined);
    }
    function onVisibility() {
      if (document.visibilityState === "hidden") flush();
    }
    function onBeforeUnload(e: BeforeUnloadEvent) {
      flush();
      if (JSON.stringify(answersRef.current) !== lastSavedJson.current) e.preventDefault();
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      flush();
    };
  }, [attempt.id, queryClient]);

  const submit = useMutation({
    mutationFn: () => testsApi.submitAttempt(attempt.id, answersRef.current, elapsedRef.current),
    onSuccess: (graded) => {
      handedIn.current = true;
      lastSavedJson.current = JSON.stringify(answersRef.current);
      clearBackup(attempt.id);
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      onSubmitted(graded);
    },
    onError: () => {
      // The answers are locked on the server even if grading failed; reload to show that state.
      queryClient.invalidateQueries({ queryKey: ["test-attempts", attempt.id] });
    },
  });

  const answeredCount = questions.filter((q) => (answers[q.id] ?? "").trim()).length;
  // Grading reads only the written answers with the AI; multiple choice is marked instantly.
  const gradingCost = gradingCredits(questions.filter((q) => !isChoice(q) && (answers[q.id] ?? "").trim()).length);
  const estimatedSeconds = attempt.test.estimatedMinutes * 60;

  if (submit.isPending) return <GradingScreen />;

  return (
    <div>
      {/* Pinned bar: progress, time, save state, hand in. */}
      <div className="sticky top-0 z-20 -mx-5 -mt-6 mb-8 border-b border-rule bg-canvas px-5 py-3 sm:-mx-8 sm:px-8 lg:-mx-12 lg:-mt-11 lg:px-12">
        <div className="flex items-center gap-x-5 gap-y-1">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-fg">{attempt.test.title}</p>
            <p className="text-meta text-fg-muted">
              <span className="tabular">
                {t.tests.answeredOf(answeredCount, questions.length)}
              </span>
              <span aria-hidden className="mx-1.5 text-fg-faint">
                ·
              </span>
              <span className={cn("tabular", elapsed > estimatedSeconds && "text-warn")} title={t.tests.attempt.timeTitle}>
                {formatClock(elapsed)} <span className="text-fg-faint">/ ~{attempt.test.estimatedMinutes} min</span>
              </span>
              <span aria-hidden className="mx-1.5 text-fg-faint">
                ·
              </span>
              <span className={cn(saveState === "offline" ? "text-warn" : "text-fg-faint")} aria-live="polite">
                {saveState === "saved"
                  ? t.common.saved
                  : saveState === "saving"
                    ? t.common.saving
                    : saveState === "offline"
                      ? t.tests.attempt.offline
                      : t.tests.attempt.editing}
              </span>
            </p>
          </div>
          <Button size="sm" onClick={() => setConfirmOpen(true)}>
            {t.tests.attempt.handIn}
          </Button>
          <MoreMenu
            className="-mr-2"
            items={[
              { label: t.tests.attempt.handInForGrading, onSelect: () => setConfirmOpen(true) },
              { label: t.tests.attempt.backToTest, onSelect: () => navigate(`/tests/${attempt.testId}`) },
              { label: cancelTry.label, onSelect: cancelTry.ask, destructive: true },
            ]}
          />
        </div>
        <div className="mt-2 h-0.5 w-full bg-rule">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${(answeredCount / questions.length) * 100}%` }} />
        </div>
      </div>

      {initial.fromBackup && (
        <p className="mb-6 text-meta text-fg-faint">{t.tests.attempt.restored}</p>
      )}
      <InlineError className="mb-6">{submit.error ? getErrorMessage(submit.error, t.tests.attempt.handInError) : null}</InlineError>

      <div className="grid grid-cols-1 gap-x-12 @5xl:grid-cols-[minmax(0,46rem)_9rem]">
        <ol className="min-w-0 space-y-12">
          {questions.map((q, i) => {
            const answered = Boolean((answers[q.id] ?? "").trim());
            return (
              <li key={q.id} id={`question-${q.id}`} className="scroll-mt-28">
                <div className="mb-3 flex items-baseline gap-3">
                  <span className="w-6 shrink-0 text-sm text-fg-faint tabular">{i + 1}.</span>
                  <InlineMarkdown className="min-w-0 flex-1 text-[1.0625rem] leading-relaxed text-fg" content={q.prompt} />
                  <span className="shrink-0 text-meta text-fg-faint tabular">
                    {t.tests.attempt.points(q.points)}
                  </span>
                </div>
                <div className="pl-9">
                  {isChoice(q) ? (
                    <ChoiceField
                      options={q.options!}
                      value={answers[q.id] ?? ""}
                      onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
                      label={t.tests.attempt.optionsLabel(i + 1)}
                    />
                  ) : (
                    <AnswerField value={answers[q.id] ?? ""} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} label={t.tests.attempt.answerLabel(i + 1)} />
                  )}
                  {/* Only the question itself, as on a real test: no topic, note or kind of question. */}
                  <p className="mt-1.5 flex justify-end text-meta text-fg-faint">
                    <span>{answered ? <Check className="inline size-3.5 text-ok" aria-label={t.tests.attempt.answered} /> : t.tests.attempt.aboutMinutes(q.estimatedMinutes)}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <aside className="hidden @5xl:block">
          <div className="sticky top-28">
            <p className="group-label mb-2">{t.tests.questions}</p>
            <div className="grid grid-cols-4 gap-1">
              {questions.map((q, i) => {
                const answered = Boolean((answers[q.id] ?? "").trim());
                return (
                  <a
                    key={q.id}
                    href={`#question-${q.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      document.getElementById(`question-${q.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className={cn(
                      "flex h-7 items-center justify-center rounded-sm border text-meta tabular transition-colors",
                      answered ? "border-accent/50 bg-accent/12 text-fg" : "border-rule text-fg-faint hover:border-rule-strong hover:text-fg"
                    )}
                    aria-label={t.tests.attempt.questionNav(i + 1, answered)}
                  >
                    {i + 1}
                  </a>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      <div className="mt-14 flex flex-col gap-3 border-t border-rule pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-fg-muted">
            {answeredCount === questions.length ? t.tests.attempt.allAnswered : t.tests.attempt.unanswered(questions.length - answeredCount)}
          </p>
          <AiAllowance cost={gradingCost} costHint={t.tests.attempt.gradingCostHint} className="mt-0.5 block" />
        </div>
        <Button size="lg" onClick={() => setConfirmOpen(true)}>
          {t.tests.attempt.handInForGrading}
        </Button>
      </div>
      {cancelTry.dialog}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        destructive={false}
        title={t.tests.attempt.confirmTitle}
        description={
          answeredCount === questions.length
            ? t.tests.attempt.confirmAll
            : t.tests.attempt.confirmPartial(answeredCount, questions.length)
        }
        confirmLabel={t.tests.attempt.handIn}
        onConfirm={() => {
          setConfirmOpen(false);
          submit.mutate();
        }}
      />
    </div>
  );
}

function GradingScreen({ error, onRetry, retrying }: { error?: string | null; onRetry?: () => void; retrying?: boolean }) {
  const t = useT();
  return (
    <Page width="reading">
      {error ? (
        <>
          <h1 className="page-title">{t.tests.attempt.gradingFailedTitle}</h1>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">
            {t.tests.attempt.gradingFailedBody(error)}
          </p>
          <Button className="mt-6" onClick={onRetry} disabled={retrying}>
            {retrying ? t.tests.attempt.grading : t.tests.attempt.gradeItAgain}
          </Button>
        </>
      ) : (
        <>
          <h1 className="page-title">{t.tests.attempt.gradingTitle}</h1>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted" aria-live="polite">
            {t.tests.attempt.gradingBody}
          </p>
          <SkeletonLines lines={4} className="mt-10" />
          <SkeletonLines lines={3} className="mt-8" />
        </>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------------------------------------
// Results

function QuestionResult({ index, question, grade, answer }: { index: number; question: testsApi.TestQuestion; grade: testsApi.QuestionGrade; answer: string }) {
  const t = useT();
  const [showModel, setShowModel] = useState(grade.awarded < grade.max);
  const tone = scoreTone(grade.max ? grade.awarded / grade.max : 0);
  return (
    <li className="py-8">
      <div className="flex items-baseline gap-3">
        <span className="w-6 shrink-0 text-sm text-fg-faint tabular">{index + 1}.</span>
        <InlineMarkdown className="min-w-0 flex-1 text-[1.0625rem] leading-relaxed text-fg" content={question.prompt} />
        <span className={cn("shrink-0 text-sm font-medium tabular", toneText[tone])}>
          {formatPoints(grade.awarded)} / {grade.max}
        </span>
      </div>

      {isChoice(question) ? (
        <ChoiceResult question={question} grade={grade} answer={answer} tone={tone} />
      ) : (
      <div className="mt-4 space-y-4 pl-9">
        <div>
          <p className="mb-1 text-meta text-fg-faint">{t.tests.attempt.yourAnswer}</p>
          {answer.trim() ? (
            <p className="whitespace-pre-wrap font-serif text-[0.9375rem] leading-relaxed text-fg-muted">{answer}</p>
          ) : (
            <p className="text-sm text-fg-faint">{t.tests.attempt.noAnswer}</p>
          )}
        </div>

        {grade.feedback && (
          <div className={cn("border-l-2 pl-3", toneBorder[tone])}>
            <InlineMarkdown className="text-[0.9375rem] text-fg" content={grade.feedback} />
          </div>
        )}

        {grade.toLearn && (
          <p className="text-[0.875rem] text-fg-muted">
            <span className="font-medium text-fg">{t.tests.attempt.toLearn}</span>
            {grade.toLearn}
          </p>
        )}

        <div>
          <button
            type="button"
            onClick={() => setShowModel((v) => !v)}
            aria-expanded={showModel}
            className="inline-flex items-center gap-1 text-[0.8125rem] text-fg-muted hover:text-fg"
          >
            <ChevronDown className={cn("size-3.5 transition-transform", showModel && "rotate-180")} />
            {showModel ? t.tests.attempt.hideModel : t.tests.attempt.showModel}
          </button>
          {showModel && (
            <div className="mt-2 space-y-2 rounded-md bg-panel px-4 py-3">
              <InlineMarkdown className="text-[0.9375rem] text-fg" content={grade.correctAnswer || question.modelAnswer || ""} />
              {question.criteria && question.criteria.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 text-[0.8125rem] text-fg-muted">
                  {question.criteria.map((c, i) => (
                    <li key={i}>
                      <InlineMarkdown className="inline" content={c} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
      )}
    </li>
  );
}

// A graded multiple-choice question: every option, with the right one and your pick marked, and why.
function ChoiceResult({
  question,
  grade,
  answer,
  tone,
}: {
  question: testsApi.TestQuestion;
  grade: testsApi.QuestionGrade;
  answer: string;
  tone: "ok" | "warn" | "bad";
}) {
  const t = useT();
  const picked = LETTERS.indexOf(answer.trim().toUpperCase() as (typeof LETTERS)[number]);
  const correct = question.correctOption ?? -1;
  return (
    <div className="mt-4 space-y-4 pl-9">
      <ul className="space-y-1.5">
        {question.options!.map((option, i) => {
          const isCorrect = i === correct;
          const isPicked = i === picked;
          return (
            <li
              key={i}
              className={cn(
                "flex items-baseline gap-3 rounded-md border px-3.5 py-2",
                isCorrect ? "border-ok/60" : isPicked ? "border-bad/60" : "border-rule"
              )}
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 translate-y-0.5 items-center justify-center rounded-full border text-meta font-medium tabular",
                  isCorrect ? "border-ok text-ok" : isPicked ? "border-bad text-bad" : "border-rule-strong text-fg-faint"
                )}
              >
                {LETTERS[i]}
              </span>
              <InlineMarkdown
                className={cn("min-w-0 flex-1 font-serif text-[0.9375rem] leading-relaxed", isCorrect || isPicked ? "text-fg" : "text-fg-muted")}
                content={option}
              />
              {isCorrect ? (
                <span className="flex shrink-0 items-center gap-1 text-meta text-ok">
                  <Check className="size-3.5" aria-hidden />
                  {isPicked ? t.tests.attempt.yourAnswer : t.tests.attempt.correct}
                </span>
              ) : isPicked ? (
                <span className="flex shrink-0 items-center gap-1 text-meta text-bad">
                  <X className="size-3.5" aria-hidden />
                  {t.tests.attempt.yourAnswer}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {picked < 0 && <p className="text-sm text-fg-faint">{t.tests.attempt.noAnswer}</p>}
      {(grade.feedback || question.modelAnswer) && (
        <div className={cn("border-l-2 pl-3", picked < 0 ? "border-rule-strong" : toneBorder[tone])}>
          <InlineMarkdown className="text-[0.9375rem] text-fg" content={grade.feedback || question.modelAnswer || ""} />
        </div>
      )}
    </div>
  );
}

function Results({ attempt, onRegrade, regradeError }: { attempt: testsApi.TestAttempt; onRegrade: () => void; regradeError: unknown }) {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | "lost">("all");
  const [confirmRegrade, setConfirmRegrade] = useState(false);
  const removeTry = useRemoveAttempt(attempt, () => navigate(`/tests/${attempt.testId}`));
  const grading = attempt.grading!;
  const byId = new Map(grading.results.map((r) => [r.id, r]));
  const questions = attempt.test.questions;
  const percent = attempt.percent ?? 0;
  const tone = scoreTone(percent / 100);
  const lost = questions.filter((q) => {
    const g = byId.get(q.id);
    return g && g.awarded < g.max;
  });

  const retake = useMutation({
    mutationFn: () => testsApi.startAttempt(attempt.testId),
    onSuccess: (next) => {
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      navigate(`/tests/attempts/${next.id}`);
    },
  });

  const shown = filter === "all" ? questions : lost;

  return (
    <Page width="reading">
      <header className="relative">
        <MoreMenu
          className="absolute -right-2 -top-1"
          items={[
            { label: t.tests.takeAgain, onSelect: () => retake.mutate(), disabled: retake.isPending },
            { label: t.tests.attempt.gradeAgain, onSelect: () => setConfirmRegrade(true) },
            { label: t.tests.attempt.allTries, onSelect: () => navigate(`/tests/${attempt.testId}`) },
            removeTry.available && { label: removeTry.label, onSelect: removeTry.ask, destructive: true },
          ]}
        />
        <p className="text-meta text-fg-faint">{t.tests.attempt.graded}</p>
        <h1 className="mt-1 flex flex-wrap items-baseline gap-x-4">
          <span className={cn("text-[2rem] font-semibold leading-tight tabular", toneText[tone])}>{t.tests.percent(Math.round(percent))}</span>
          <span className="text-lg text-fg-muted tabular">
            {t.tests.attempt.pointsOfTotal(formatPoints(attempt.awardedPoints ?? 0), attempt.totalPoints)}
          </span>
        </h1>
        <p className="mt-1 text-[0.8125rem] text-fg-faint">
          {t.tests.answeredOf(attempt.answeredCount, questions.length)} · {formatDuration(attempt.elapsedSeconds)}
        </p>
        {grading.summary && <InlineMarkdown className="mt-6 text-[1rem] leading-relaxed text-fg" content={grading.summary} />}
      </header>

      {(grading.strengths.length > 0 || grading.toReview.length > 0) && (
        <div className="mt-8 grid grid-cols-1 gap-6 border-y border-rule py-6 sm:grid-cols-2">
          {grading.strengths.length > 0 && (
            <div>
              <p className="group-label mb-2">{t.tests.attempt.strengths}</p>
              <ul className="space-y-1 text-[0.875rem] text-fg-muted">
                {grading.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          {grading.toReview.length > 0 && (
            <div>
              <p className="group-label mb-2">{t.tests.attempt.toReview}</p>
              <ul className="space-y-1 text-[0.875rem] text-fg-muted">
                {grading.toReview.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="mt-8 flex flex-wrap gap-2">
        <Button onClick={() => retake.mutate()} disabled={retake.isPending}>
          {retake.isPending ? t.tests.starting : t.tests.takeAgain}
        </Button>
        <Button variant="ghost" asChild>
          <Link to={`/tests/${attempt.testId}`}>{t.tests.attempt.allTries}</Link>
        </Button>
      </div>
      {removeTry.dialog}
      <InlineError className="mt-3">
        {retake.error
          ? getErrorMessage(retake.error, t.tests.attempt.newTryError)
          : regradeError
            ? t.tests.attempt.regradeError(getErrorMessage(regradeError, t.tests.attempt.regradeFailed))
            : null}
      </InlineError>
      <ConfirmDialog
        open={confirmRegrade}
        onOpenChange={setConfirmRegrade}
        title={t.tests.attempt.regradeTitle}
        description={t.tests.attempt.regradeDescription}
        confirmLabel={t.tests.attempt.gradeAgain}
        destructive={false}
        onConfirm={() => {
          setConfirmRegrade(false);
          onRegrade();
        }}
      />

      <div className="mt-12 flex items-center justify-between border-b border-rule pb-3">
        <h2 className="section-title">{t.tests.attempt.answers}</h2>
        {lost.length > 0 && lost.length < questions.length && (
          <Segmented
            label={t.tests.attempt.show}
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: t.common.all },
              { value: "lost", label: t.tests.attempt.lostPoints(lost.length) },
            ]}
          />
        )}
      </div>
      <ol className="divide-y divide-rule">
        {shown.map((q) => (
          <QuestionResult key={q.id} index={questions.indexOf(q)} question={q} grade={byId.get(q.id)!} answer={attempt.answers[q.id] ?? ""} />
        ))}
      </ol>
    </Page>
  );
}

// ---------------------------------------------------------------------------------------------

export function TestAttemptPage() {
  const t = useT();
  const { attemptId } = useParams<{ attemptId: string }>();
  const queryClient = useQueryClient();
  // Answers in progress live on this page; a refresh could reload the app under them.
  usePauseRefresh();
  const { data: attempt, isLoading, isError } = useQuery({
    queryKey: ["test-attempts", attemptId],
    queryFn: () => testsApi.getAttempt(attemptId!),
    enabled: Boolean(attemptId),
    // While someone else (another tab, a refresh mid-grading) is grading, check back.
    refetchInterval: (q) => (q.state.data?.status === "grading" ? 4000 : false),
    refetchOnWindowFocus: false,
  });

  // Time spent here counts towards the test (and its subject) in the statistics.
  const testId = attempt?.testId;
  useEffect(() => {
    if (!testId) return;
    setActivityHint({ area: "tests", testId });
    return () => setActivityHint(null);
  }, [testId]);

  const regrade = useMutation({
    mutationFn: () => testsApi.submitAttempt(attemptId!),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["test-attempts", attemptId] });
      queryClient.invalidateQueries({ queryKey: ["tests"] });
    },
  });

  const regradeAgain = useMutation({
    mutationFn: () => testsApi.regradeAttempt(attemptId!),
    onSuccess: (graded) => queryClient.setQueryData(["test-attempts", attemptId], graded),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });

  if (isLoading) {
    return (
      <Page width="reading">
        <Skeleton className="h-5 w-1/2" />
        <SkeletonLines lines={3} className="mt-10" />
      </Page>
    );
  }
  if (isError || !attempt) return <Navigate to="/tests" replace />;

  if (regradeAgain.isPending) return <GradingScreen />;
  if (attempt.status === "graded" && attempt.grading) {
    return <Results attempt={attempt} onRegrade={() => regradeAgain.mutate()} regradeError={regradeAgain.error} />;
  }
  if (attempt.status === "grading" || regrade.isPending) return <GradingScreen />;
  if (attempt.status === "submitted") {
    return (
      <GradingScreen
        error={regrade.error ? getErrorMessage(regrade.error, t.tests.attempt.gradingFailed) : attempt.gradingError || t.tests.attempt.gradingFailedDot}
        onRetry={() => regrade.mutate()}
        retrying={regrade.isPending}
      />
    );
  }

  return (
    <Page width="wide">
      <TakeTest
        key={attempt.id}
        attempt={attempt}
        onSubmitted={(graded) => queryClient.setQueryData(["test-attempts", attemptId], graded)}
      />
    </Page>
  );
}
