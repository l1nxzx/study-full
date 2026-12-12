import { Pencil, Plus } from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Page, PageHeader, Section } from "@/components/layout/PageHeader";
import { ClassNoteRow, ClassTestRow } from "@/components/classes/ClassFeedRows";
import { NoteRow } from "@/components/notes/NoteRow";
import { SavedNoteRow } from "@/components/notes/SavedNoteRow";
import { ClassCard } from "@/components/schedule/ClassCard";
import { ClassSessionFormDialog } from "@/components/schedule/ClassSessionFormDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { SubjectSwatch } from "@/components/shared/SubjectSwatch";
import { SubjectFormDialog } from "@/components/subjects/SubjectFormDialog";
import { SubjectStatsSection } from "@/components/stats/EntityStats";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import { TaskItem } from "@/components/tasks/TaskItem";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useClassFeed } from "@/hooks/useClassGroups";
import { usePreferences } from "@/hooks/usePreferences";
import { useSavedSharedNotes } from "@/hooks/useSharing";
import { useSubject } from "@/hooks/useSubjects";
import { useDeleteTask, useUpdateTask } from "@/hooks/useTasks";
import { useT } from "@/i18n";
import { formatDayShort } from "@/lib/date";

export function SubjectPage() {
  const t = useT();
  const tp = t.planner.subjectPage;
  const { id } = useParams<{ id: string }>();
  const { data: subject, isLoading } = useSubject(id);
  // Classmates' notes and tests in this subject (theirs with the same code), from your classes and groups.
  const { data: classFeed } = useClassFeed();
  const { preferences } = usePreferences();
  const hiddenIds = new Set(preferences.hiddenClassNotes ?? []);
  const classNotes = preferences.showClassNotes === false ? [] : (classFeed?.notes ?? []).filter((n) => n.subjectId === id && !hiddenIds.has(n.id));
  const classTests = (classFeed?.tests ?? []).filter((x) => x.subjectId === id);
  // Shared notes you added to your list, placed under this subject (they win over the class copy).
  const { data: savedShared } = useSavedSharedNotes();
  const savedHere = (savedShared ?? []).filter((n) => n.access === "ok" && n.subjectId === id);
  const savedIds = new Set(savedHere.map((n) => n.noteId));
  const classNotesHere = classNotes.filter((n) => !savedIds.has(n.id));
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();

  if (isLoading) {
    return (
      <Page width="wide">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="mt-3 h-3 w-32" />
        <div className="mt-12 space-y-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      </Page>
    );
  }

  if (!subject) {
    return <Navigate to="/dashboard" replace />;
  }

  const sortedSchedule = [...subject.schedule].sort(
    (a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.startTime.localeCompare(b.startTime)
  );

  return (
    <Page width="wide">
      <PageHeader
        title={
          <h1 className="page-title flex items-center gap-3">
            {subject.icon ? <span className="text-xl leading-none">{subject.icon}</span> : <SubjectSwatch color={subject.color} className="size-3" />}
            {subject.name}
          </h1>
        }
        description={tp.summary(subject.noteCount, subject.upcomingTasks.length)}
        actions={
          <>
            <SubjectFormDialog
              editingSubject={subject}
              trigger={
                <Button variant="ghost" size="sm">
                  <Pencil /> {t.planner.actions.editSubject}
                </Button>
              }
            />
            <Button variant="ghost" size="sm" asChild>
              <Link to={`/tests/new?subjectId=${subject.id}`}>{tp.makeTest}</Link>
            </Button>
            <Button asChild>
              <Link to={`/notes/new?subjectId=${subject.id}`}>
                <Plus /> {t.planner.actions.newNote}
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-x-14 gap-y-12 @4xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-12">
          {/* Your notes and the ones shared with you in this subject, newest first; shared ones are marked. */}
          <Section title={tp.notes} description={subject.noteCount > subject.recentNotes.length ? tp.mostRecent : undefined}>
            {subject.recentNotes.length + savedHere.length + classNotesHere.length === 0 ? (
              <EmptyState title={tp.noNotesTitle} description={tp.noNotesDescription} />
            ) : (
              <div className="divide-y divide-rule">
                {[
                  ...subject.recentNotes.map((note) => ({ date: note.date, el: <NoteRow key={note.id} note={note} subject={subject} showSubject={false} /> })),
                  ...savedHere.map((note) => ({ date: note.date ?? note.addedAt.slice(0, 10), el: <SavedNoteRow key={`s-${note.noteId}`} note={note} onRemove={() => undefined} /> })),
                  ...classNotesHere.map((note) => ({ date: note.date, el: <ClassNoteRow key={`n-${note.id}`} note={note} showSubject={false} /> })),
                ]
                  .sort((x, y) => y.date.localeCompare(x.date))
                  .map((x) => x.el)}
              </div>
            )}
            {subject.noteCount > subject.recentNotes.length && (
              <Link to="/notes" className="mt-2 inline-block text-[0.8125rem] text-fg-muted hover:text-accent">
                {tp.seeAllNotes(subject.noteCount)}
              </Link>
            )}
          </Section>

          {classTests.length > 0 && (
            <Section title={tp.classTests}>
              <div className="divide-y divide-rule">
                {classTests.map((test) => (
                  <ClassTestRow key={`t-${test.id}`} test={test} showSubject={false} />
                ))}
              </div>
            </Section>
          )}

          <Section
            title={tp.openTasks}
            action={
              <TaskFormDialog
                defaultSubjectId={subject.id}
                trigger={
                  <Button variant="ghost" size="sm" className="-mr-2.5">
                    <Plus /> {t.planner.actions.addTask}
                  </Button>
                }
              />
            }
          >
            {subject.upcomingTasks.length === 0 ? (
              <p className="py-4 text-sm text-fg-faint">{tp.nothingOpen}</p>
            ) : (
              <div className="divide-y divide-rule">
                {subject.upcomingTasks.map((task) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    onToggle={(completed) => updateTask.mutate({ id: task.id, input: { completed } })}
                    onDelete={() => deleteTask.mutate(task.id)}
                  />
                ))}
              </div>
            )}
          </Section>
        </div>

        <aside className="space-y-10">
          <SubjectStatsSection subjectId={subject.id} />

          <section>
            <h2 className="group-label border-b border-rule pb-2">{tp.weeklyClasses}</h2>
            {sortedSchedule.length === 0 ? (
              <p className="py-3 text-sm text-fg-faint">{tp.noWeeklyClasses}</p>
            ) : (
              <div className="divide-y divide-rule">
                {sortedSchedule.map((classItem) => (
                  <ClassCard key={classItem.id} classItem={classItem} subject={subject} showWeekday />
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="flex items-end justify-between border-b border-rule pb-1">
              <h2 className="group-label pb-1">{tp.classSessions}</h2>
              <div className="-mr-2.5">
                <ClassSessionFormDialog subjectId={subject.id} />
              </div>
            </div>
            {subject.recentSessions.length === 0 ? (
              <p className="py-3 text-sm leading-relaxed text-fg-faint">{tp.noSessions}</p>
            ) : (
              <ul className="divide-y divide-rule">
                {subject.recentSessions.map((session) => (
                  <li key={session.id}>
                    <Link to={`/class-sessions/${session.id}`} className="group flex items-baseline justify-between gap-3 py-2.5 text-sm">
                      <span className="truncate text-fg transition-colors group-hover:text-accent">{session.title || tp.lesson}</span>
                      <span className="shrink-0 text-meta text-fg-faint tabular">{formatDayShort(session.date)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </Page>
  );
}
