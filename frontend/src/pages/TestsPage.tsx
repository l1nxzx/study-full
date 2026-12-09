import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import * as testsApi from "@/api/tests";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { SubjectLabel } from "@/components/shared/SubjectSwatch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ClassTestRow } from "@/components/classes/ClassFeedRows";
import { useClassFeed } from "@/hooks/useClassGroups";
import { useSubjects } from "@/hooks/useSubjects";
import { dateLocale, useT } from "@/i18n";
import { describeSettings, testTitle } from "@/lib/testLabels";
import { cn } from "@/lib/utils";
import { FRESHNESS } from "@/lib/freshness";

function ScoreText({ percent }: { percent: number }) {
  const t = useT();
  return <span className={cn("tabular", percent >= 85 ? "text-ok" : percent >= 50 ? "text-fg" : "text-bad")}>{t.tests.percent(Math.round(percent))}</span>;
}

export function TestsPage() {
  const t = useT();
  const { data: tests, isLoading, isError } = useQuery({
    queryKey: ["tests"],
    queryFn: testsApi.listTests,
    staleTime: FRESHNESS.tests,
    // Tests being written fill in on their own.
    refetchInterval: (q) => (q.state.data?.some((t) => t.status === "generating") ? 4000 : false),
  });
  const { data: subjects } = useSubjects();
  const subjectById = new Map((subjects || []).map((s) => [s.id, s]));
  // Classmates' tests for your classes and groups: the ones you've taken are in the list above
  // (under your subject with the same code); the others are listed below it.
  const { data: classFeed } = useClassFeed();
  const feedSubject = new Map((classFeed?.tests ?? []).map((x) => [x.id, x.subjectId]));
  const listed = new Set((tests ?? []).map((x) => x.id));
  const untaken = (classFeed?.tests ?? []).filter((x) => !listed.has(x.id));

  const graded = (tests || []).filter((t) => t.gradedCount > 0);
  const average = graded.length ? graded.reduce((s, t) => s + (t.lastPercent ?? 0), 0) / graded.length : null;

  const newTest = (
    <Button asChild>
      <Link to="/tests/new">
        <Plus /> {t.tests.list.newTest}
      </Link>
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title={t.tests.list.title}
        description={
          graded.length > 0 && average !== null
            ? t.tests.list.gradedSummary(graded.length, Math.round(average))
            : t.tests.list.description
        }
        actions={newTest}
      />

      {isLoading && (
        <div className="divide-y divide-rule">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="py-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="mt-2.5 h-3 w-1/2" />
            </div>
          ))}
        </div>
      )}
      {isError && <InlineError>{t.tests.list.loadError}</InlineError>}

      {tests?.length === 0 && (
        <EmptyState
          title={t.tests.list.emptyTitle}
          description={t.tests.list.emptyDescription}
          action={newTest}
        />
      )}

      {tests && tests.length > 0 && (
        <ul className="divide-y divide-rule border-t border-rule">
          {tests.map((test) => {
            const subjectId = test.fromClass ? (feedSubject.get(test.id) ?? null) : test.subjectId;
            const subject = subjectId ? subjectById.get(subjectId) : undefined;
            return (
              <li key={test.id}>
                <Link to={`/tests/${test.id}`} className="group flex gap-6 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif text-[1.0625rem] font-medium text-fg transition-colors group-hover:text-accent">{testTitle(test)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta text-fg-muted">
                      {subject && <SubjectLabel name={subject.name} color={subject.color} />}
                      {subject && <span aria-hidden>·</span>}
                      <span>
                        {test.fromClass && t.tests.list.classTest}
                        {test.status === "ready"
                          ? t.tests.list.readyMeta(test.questionCount, test.totalPoints, test.estimatedMinutes)
                          : t.tests.list.plannedMeta(test.plannedQuestionCount, test.estimatedMinutes)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-meta text-fg-faint">{describeSettings(test.settings)}</p>
                  </div>
                  <div className="shrink-0 text-right text-[0.8125rem]">
                    {test.status === "generating" ? (
                      <span className="text-accent">{t.tests.list.beingWritten}</span>
                    ) : test.status === "failed" ? (
                      <span className="text-bad">{t.tests.list.failed}</span>
                    ) : test.openAttemptId ? (
                      <span className="text-accent">{t.common.inProgress}</span>
                    ) : test.lastPercent !== null ? (
                      <span className="text-fg-muted">
                        {t.tests.list.last}<ScoreText percent={test.lastPercent} />
                        {test.gradedCount > 1 && test.bestPercent !== null && (
                          <span className="block text-meta text-fg-faint">{t.tests.list.best(Math.round(test.bestPercent))}</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-fg-faint">{t.tests.list.notTaken}</span>
                    )}
                    <span className="mt-0.5 block text-meta text-fg-faint">{formatDistanceToNow(parseISO(test.lastActivityAt), { addSuffix: true, locale: dateLocale() })}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {untaken.length > 0 && (
        <section className="mt-12">
          <h2 className="group-label border-b border-rule pb-2">{t.tests.list.fromClasses}</h2>
          <div className="divide-y divide-rule">
            {untaken.map((test) => (
              <ClassTestRow key={test.id} test={test} subject={test.subjectId ? subjectById.get(test.subjectId) : undefined} />
            ))}
          </div>
        </section>
      )}
    </Page>
  );
}
