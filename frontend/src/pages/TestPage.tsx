import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { useState } from "react";
import { Lock, Users, X } from "lucide-react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { getErrorMessage } from "@/api/client";
import * as testsApi from "@/api/tests";
import { Page, PageHeader, Section } from "@/components/layout/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { MoreMenu } from "@/components/shared/MoreMenu";
import { useRemoveAttempt } from "@/components/tests/useRemoveAttempt";
import { InlineError } from "@/components/shared/EmptyState";
import { SubjectLabel } from "@/components/shared/SubjectSwatch";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonLines } from "@/components/ui/skeleton";
import { useSubjects } from "@/hooks/useSubjects";
import { AudiencePicker } from "@/components/classes/AudiencePicker";
import { audienceKey, useAudiences } from "@/hooks/useClassGroups";
import { useToast } from "@/hooks/useToast";
import { rememberWritingTest } from "@/hooks/useTestWritingWatcher";
import { dateLocale, useT } from "@/i18n";
import { formatDayShort } from "@/lib/date";
import { describeSettings, formatDuration, formatPoints, testTitle } from "@/lib/testLabels";
import { cn } from "@/lib/utils";

function AttemptBars({ attempts }: { attempts: testsApi.TestAttemptSummary[] }) {
  const t = useT();
  const graded = attempts.filter((a) => a.status === "graded").reverse();
  if (graded.length < 2) return null;
  return (
    <div className="mt-6">
      <p className="mb-2 text-meta text-fg-faint">{t.tests.test.scoresPerTry}</p>
      <div className="flex h-20 items-end gap-1.5" role="img" aria-label={t.tests.test.scoresLabel(graded.map((a) => t.tests.percent(Math.round(a.percent ?? 0))).join(", "))}>
        {graded.map((a) => (
          <div key={a.id} className="flex w-8 flex-col items-center gap-1">
            <span className="text-[0.6875rem] text-fg-faint tabular">{Math.round(a.percent ?? 0)}</span>
            <div className="w-full rounded-t-xs bg-accent/70" style={{ height: `${Math.max(4, ((a.percent ?? 0) / 100) * 56)}px` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function TryRow({ attempt: a, questionCount }: { attempt: testsApi.TestAttemptSummary; questionCount: number }) {
  const t = useT();
  const navigate = useNavigate();
  const remove = useRemoveAttempt(a);
  const to = `/tests/attempts/${a.id}`;
  return (
    <li className="flex items-center gap-2">
      <Link to={to} className="group flex min-w-0 flex-1 items-baseline justify-between gap-4 py-3">
        <span className="min-w-0">
          <span className="block text-sm text-fg group-hover:text-accent">{`${formatDayShort(a.startedAt)}, ${format(parseISO(a.startedAt), "HH:mm", { locale: dateLocale() })}`}</span>
          <span className="block text-meta text-fg-faint">
            {a.status === "graded"
              ? `${formatDuration(a.elapsedSeconds)} · ${t.tests.answeredOf(a.answeredCount, questionCount)}`
              : a.status === "in_progress"
                ? `${t.common.inProgress} · ${t.tests.answeredOf(a.answeredCount, questionCount)}`
                : a.gradingError
                  ? t.tests.test.gradingFailedRow
                  : t.tests.test.beingGraded}
          </span>
        </span>
        {a.status === "graded" && a.percent !== null && (
          <span className="shrink-0 text-right">
            <span className={cn("block text-sm font-medium tabular", a.percent >= 85 ? "text-ok" : a.percent >= 50 ? "text-fg" : "text-bad")}>
              {t.tests.percent(Math.round(a.percent))}
            </span>
            <span className="block text-meta text-fg-faint tabular">
              {t.tests.test.pointsOf(formatPoints(a.awardedPoints ?? 0), a.totalPoints)}
            </span>
          </span>
        )}
      </Link>
      <MoreMenu
        label={t.tests.test.tryActions}
        items={[
          { label: a.status === "in_progress" ? t.tests.test.continue : a.status === "graded" ? t.tests.test.seeResults : t.common.open, onSelect: () => navigate(to) },
          remove.available && { label: remove.label, onSelect: remove.ask, destructive: true },
        ]}
      />
      {remove.dialog}
    </li>
  );
}

export function TestPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: test, isLoading, isError } = useQuery({
    queryKey: ["tests", id],
    queryFn: () => testsApi.getTest(id!),
    enabled: Boolean(id),
    // While the test is being written, check back until its questions are in.
    refetchInterval: (q) => (q.state.data?.status === "generating" ? 3000 : false),
  });
  const { data: subjects } = useSubjects();
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Class tests: someone else's test you can take (not write again, share or delete).
  const isMine = test?.mine !== false;
  // A class or one of its groups (a test goes to one of them per class).
  const audiences = useAudiences(isMine);
  const shareable = audiences.filter((a) => !(test?.sharedWith ?? []).some((x) => x.id === a.classId));
  const { toast } = useToast();
  const share = useMutation({
    mutationFn: (key: string) => {
      const a = audiences.find((x) => audienceKey(x) === key)!;
      return testsApi.shareTest(id!, a.classId, a.group);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["tests", id], updated);
      void queryClient.invalidateQueries({ queryKey: ["class-groups"] });
      toast({ title: t.tests.test.sharedToast, description: t.tests.test.sharedToastDescription });
    },
    onError: (err) => toast({ title: t.tests.test.shareError, description: getErrorMessage(err), variant: "destructive" }),
  });
  const unshare = useMutation({
    mutationFn: (classId: string) => testsApi.unshareTest(id!, classId),
    onSuccess: (updated) => {
      queryClient.setQueryData(["tests", id], updated);
      void queryClient.invalidateQueries({ queryKey: ["class-groups"] });
    },
  });

  const start = useMutation({
    mutationFn: () => testsApi.startAttempt(id!),
    onSuccess: (attempt) => {
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      navigate(`/tests/attempts/${attempt.id}`);
    },
  });

  const regenerate = useMutation({
    mutationFn: () => testsApi.createTest({ noteIds: test!.noteIds, settings: test!.settings }),
    onSuccess: (created) => {
      rememberWritingTest(created.id);
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      navigate(`/tests/${created.id}`);
    },
  });

  const retry = useMutation({
    mutationFn: () => testsApi.retryTest(id!),
    onSuccess: (updated) => {
      rememberWritingTest(updated.id);
      queryClient.setQueryData(["tests", id], updated);
      queryClient.invalidateQueries({ queryKey: ["tests"], exact: true });
    },
  });

  const openAttempt = test?.attempts.find((a) => a.status === "in_progress");
  const cancelOpen = useRemoveAttempt(openAttempt);

  const remove = useMutation({
    mutationFn: () => testsApi.deleteTest(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tests"] });
      navigate("/tests");
    },
  });

  if (isLoading) {
    return (
      <Page>
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="mt-3 h-3 w-1/3" />
        <Skeleton className="mt-10 h-10 w-40" />
      </Page>
    );
  }
  if (isError || !test) return <Navigate to="/tests" replace />;

  const subject = test.subjectId ? subjects?.find((s) => s.id === test.subjectId) : undefined;
  const open = test.attempts.find((a) => a.status !== "graded");
  const graded = test.attempts.filter((a) => a.status === "graded");
  const best = graded.length ? Math.max(...graded.map((a) => a.percent ?? 0)) : null;

  const deleteDialog = (
    <ConfirmDialog
      open={confirmDelete}
      onOpenChange={setConfirmDelete}
      title={t.tests.test.deleteTitle}
      description={
        test.status === "generating"
          ? t.tests.test.deleteGenerating
          : t.tests.test.deleteReady
      }
      confirmLabel={t.tests.test.deleteConfirm}
      onConfirm={() => remove.mutate()}
      isLoading={remove.isPending}
    />
  );

  if (test.status !== "ready") {
    const writing = test.status === "generating";
    return (
      <Page width="reading">
        <PageHeader
          title={writing ? t.tests.test.writingTitle : t.tests.test.failedTitle}
          description={t.tests.test.pendingMeta(testTitle(test), test.plannedQuestionCount, test.estimatedMinutes)}
          menu={<MoreMenu items={[{ label: writing ? t.tests.test.cancelAndDelete : t.tests.test.deleteThis, onSelect: () => setConfirmDelete(true), destructive: true }]} />}
        />
        {writing ? (
          <div role="status">
            <p className="text-[0.9375rem] leading-relaxed text-fg">
              {t.tests.test.writingBody(test.plannedQuestionCount)}
              {test.generationStartedAt &&
                t.tests.test.writingStarted(formatDistanceToNow(parseISO(test.generationStartedAt), { addSuffix: true, locale: dateLocale() }))}
              {t.tests.test.writingDuration}
            </p>
            <p className="mt-2 text-sm text-fg-muted">
              {t.tests.test.writingLeave}
            </p>
            <SkeletonLines lines={3} className="mt-10" />
            <SkeletonLines lines={4} className="mt-8" />
          </div>
        ) : (
          <div>
            <p className="text-[0.9375rem] leading-relaxed text-fg-muted">{test.generationError || t.tests.test.failedFallback}</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button onClick={() => retry.mutate()} disabled={retry.isPending}>
                {retry.isPending ? t.tests.starting : t.common.retry}
              </Button>
            </div>
            <InlineError className="mt-3">{retry.error ? getErrorMessage(retry.error, t.tests.test.retryError) : null}</InlineError>
          </div>
        )}
        {deleteDialog}
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        title={<h1 className="material-title">{test.title}</h1>}
        description={
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {subject && <SubjectLabel name={subject.name} color={subject.color} />}
            {subject && <span aria-hidden>·</span>}
            <span>
              {t.tests.test.readyMeta(test.questionCount, test.totalPoints, test.estimatedMinutes)}
            </span>
            {!isMine && (
              <>
                <span aria-hidden>·</span>
                <span>
                  {t.tests.test.classTestBy(test.author?.name ?? test.author?.email ?? t.tests.test.classmate)}
                  {test.sharedWith?.length ? t.tests.test.inClasses(test.sharedWith.map((c) => c.name).join(", ")) : ""}
                </span>
              </>
            )}
          </span>
        }
        menu={
          <MoreMenu
            items={[
              { label: t.tests.test.newSameSettings, onSelect: () => regenerate.mutate(), disabled: regenerate.isPending },
              open && { label: open.status === "in_progress" ? t.tests.test.continueOpen : t.tests.test.seeGrading, onSelect: () => navigate(`/tests/attempts/${open.id}`) },
              cancelOpen.available && { label: t.tests.test.cancelOpen, onSelect: cancelOpen.ask, destructive: true },
              isMine && { label: t.tests.test.deleteThis, onSelect: () => setConfirmDelete(true), destructive: true },
            ]}
          />
        }
      />

      {isMine && (shareable.length > 0 || (test.sharedWith?.length ?? 0) > 0) && (
        <div className="-mt-4 mb-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.8125rem]">
          {(test.sharedWith ?? []).map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1.5 rounded-sm bg-tint px-2 py-1 text-fg-muted">
              <Users className="size-3.5" /> {t.tests.test.sharedWith(c.groupName ? `${c.name} · ${c.groupName}` : c.name)}
              <button type="button" className="ml-1 text-fg-faint hover:text-fg" onClick={() => unshare.mutate(c.id)} disabled={unshare.isPending} aria-label={t.tests.test.stopSharingLabel(c.name)} title={t.tests.test.stopSharingTitle}>
                <X className="size-3.5" />
              </button>
            </span>
          ))}
          {shareable.length > 0 && (
            <AudiencePicker
              excludeClasses={new Set((test.sharedWith ?? []).map((c) => c.id))}
              onPick={(a) => a && share.mutate(audienceKey(a))}
              trigger={
                <Button variant="ghost" size="sm" className="h-8 gap-1.5 whitespace-nowrap px-2 text-[0.8125rem] text-accent hover:text-accent">
                  <Users className="size-3.5" /> {t.tests.test.shareWithClass}
                </Button>
              }
            />
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-x-14 gap-y-12 @4xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-12">
          <section>
            <p className="text-sm text-fg-muted">{describeSettings(test.settings)}</p>
            {test.settings.instructions && <p className="mt-2 text-sm italic text-fg-faint">{t.tests.test.quote(test.settings.instructions)}</p>}
            <div className="mt-6 flex flex-wrap items-center gap-2">
              {open ? (
                <Button size="lg" asChild>
                  <Link to={`/tests/attempts/${open.id}`}>
                    {open.status === "in_progress" ? t.tests.test.continueAnswered(open.answeredCount, test.questionCount) : t.tests.test.seeGrading}
                  </Link>
                </Button>
              ) : (
                <Button size="lg" onClick={() => start.mutate()} disabled={start.isPending}>
                  {start.isPending ? t.tests.starting : graded.length > 0 ? t.tests.takeAgain : t.tests.test.start}
                </Button>
              )}
            </div>
            {!open && graded.length === 0 && (
              <p className="mt-3 text-meta text-fg-faint">{t.tests.test.savedHint}</p>
            )}
            <InlineError className="mt-3">
              {start.error ? getErrorMessage(start.error, t.tests.test.startError) : regenerate.error ? getErrorMessage(regenerate.error, t.tests.test.regenerateError) : null}
            </InlineError>
          </section>

          <Section title={t.tests.test.tries} description={graded.length > 0 ? t.tests.test.triesSummary(Math.round(best!), graded.length) : undefined}>
            {test.attempts.length === 0 ? (
              <p className="py-4 text-sm text-fg-faint">{t.tests.test.notTakenYet}</p>
            ) : (
              <ul className="divide-y divide-rule">
                {test.attempts.map((a) => (
                  <TryRow key={a.id} attempt={a} questionCount={test.questionCount} />
                ))}
              </ul>
            )}
            <AttemptBars attempts={test.attempts} />
          </Section>
        </div>

        <aside className="space-y-8">
          <section>
            <h2 className="group-label border-b border-rule pb-2">{t.tests.test.covers}</h2>
            <ul className="divide-y divide-rule">
              {test.noteIds.map((noteId, i) => {
                const access = test.noteAccess?.[i] ?? { kind: "own" as const, token: null };
                const title = test.noteTitles[i] ?? t.tests.test.noteFallback;
                return (
                  <li key={noteId}>
                    {access.kind === "none" ? (
                      // You can take the test, but this note isn't shared with you.
                      <span className="block py-2" title={t.tests.test.noteNotShared}>
                        <span className="flex items-center gap-1.5 truncate font-serif text-[0.9375rem] text-fg-muted">
                          <Lock className="size-3.5 shrink-0 text-fg-faint" aria-hidden /> {title}
                        </span>
                        <span className="block text-meta text-fg-faint">{t.tests.test.noteNotShared}</span>
                      </span>
                    ) : (
                      <Link
                        to={access.kind === "own" ? `/notes/${noteId}` : `/shared/${access.token}`}
                        className="block truncate py-2 font-serif text-[0.9375rem] text-fg hover:text-accent"
                      >
                        {title}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </div>

      {deleteDialog}
      {cancelOpen.dialog}
    </Page>
  );
}
