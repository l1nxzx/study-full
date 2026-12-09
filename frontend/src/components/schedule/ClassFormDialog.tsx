import { type FormEvent, useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { InlineError } from "@/components/shared/EmptyState";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCreateClass, useDeleteClass, useUpdateClass } from "@/hooks/useClasses";
import { useSubjects } from "@/hooks/useSubjects";
import { tr, useT } from "@/i18n";
import { weekdayLabelFull } from "@/lib/nav";
import type { ClassEntity, Weekday } from "@/types";

const WEEKDAY_OPTIONS: Weekday[] = [1, 2, 3, 4, 5, 0, 6];

interface ClassFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingClass?: ClassEntity | null;
  defaultSubjectId?: string;
}

export function ClassFormDialog({ open, onOpenChange, editingClass, defaultSubjectId }: ClassFormDialogProps) {
  const t = useT();
  const tc = t.planner.classForm;
  const { data: subjects } = useSubjects();
  const createClass = useCreateClass();
  const updateClass = useUpdateClass();
  const deleteClass = useDeleteClass();

  const [subjectId, setSubjectId] = useState(defaultSubjectId || "");
  const [weekday, setWeekday] = useState<Weekday>(1);
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("08:45");
  const [room, setRoom] = useState("");
  const [teacher, setTeacher] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      if (editingClass) {
        setSubjectId(editingClass.subjectId);
        setWeekday(editingClass.weekday);
        setStartTime(editingClass.startTime);
        setEndTime(editingClass.endTime);
        setRoom(editingClass.room || "");
        setTeacher(editingClass.teacher || "");
      } else {
        setSubjectId(defaultSubjectId || subjects?.[0]?.id || "");
        setWeekday(1);
        setStartTime("08:00");
        setEndTime("08:45");
        setRoom("");
        setTeacher("");
      }
    }
  }, [open, editingClass, defaultSubjectId, subjects]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const input = { subjectId, weekday, startTime, endTime, room: room || undefined, teacher: teacher || undefined };
    try {
      if (editingClass) {
        await updateClass.mutateAsync({ id: editingClass.id, input });
      } else {
        await createClass.mutateAsync(input);
      }
      onOpenChange(false);
    } catch (err) {
      setError(getErrorMessage(err, tr().planner.classForm.saveError));
    }
  }

  async function handleDelete() {
    if (!editingClass) return;
    await deleteClass.mutateAsync(editingClass.id);
    onOpenChange(false);
  }

  const isSubmitting = createClass.isPending || updateClass.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editingClass ? tc.editTitle : t.planner.actions.addClass}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5">
          <Field label={t.planner.fields.subject}>
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger aria-label={t.planner.fields.subject}>
                <SelectValue placeholder={tc.chooseSubject} />
              </SelectTrigger>
              <SelectContent>
                {subjects?.map((subject) => (
                  <SelectItem key={subject.id} value={subject.id}>
                    {subject.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label={t.planner.fields.day}>
            <Select value={String(weekday)} onValueChange={(v) => setWeekday(Number(v) as Weekday)}>
              <SelectTrigger aria-label={t.planner.fields.day}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WEEKDAY_OPTIONS.map((day) => (
                  <SelectItem key={day} value={String(day)}>
                    {weekdayLabelFull(day)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label={tc.starts} htmlFor="class-start">
              <Input id="class-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
            </Field>
            <Field label={tc.ends} htmlFor="class-end">
              <Input id="class-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label={tc.room} htmlFor="class-room">
              <Input id="class-room" value={room} onChange={(e) => setRoom(e.target.value)} />
            </Field>
            <Field label={tc.teacher} htmlFor="class-teacher">
              <Input id="class-teacher" value={teacher} onChange={(e) => setTeacher(e.target.value)} />
            </Field>
          </div>

          <InlineError>{error}</InlineError>

          <DialogFooter className="sm:justify-between">
            {editingClass ? (
              <Button type="button" variant="ghost" className="text-bad hover:bg-bad/10 hover:text-bad" onClick={handleDelete} disabled={deleteClass.isPending}>
                {tc.deleteClass}
              </Button>
            ) : (
              <span className="hidden sm:block" />
            )}
            <Button type="submit" disabled={!subjectId || isSubmitting}>
              {isSubmitting ? t.common.saving : editingClass ? t.planner.actions.saveChanges : t.planner.actions.addClass}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
