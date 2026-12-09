import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { getErrorMessage } from "@/api/client";
import type { TestSettings } from "@/api/tests";
import * as templatesApi from "@/api/testTemplates";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InlineError } from "@/components/shared/EmptyState";
import { MoreMenu } from "@/components/shared/MoreMenu";
import { SubjectSwatch } from "@/components/shared/SubjectSwatch";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSubjects } from "@/hooks/useSubjects";
import { useToast } from "@/hooks/useToast";
import { useT } from "@/i18n";

const NONE = "none";

function sameSettings(a: TestSettings, b: TestSettings) {
  return (
    a.difficulty === b.difficulty &&
    a.thinking === b.thinking &&
    a.logic === b.logic &&
    a.durationMinutes === b.durationMinutes &&
    (a.instructions ?? "").trim() === (b.instructions ?? "").trim() &&
    (a.questionCount ?? null) === (b.questionCount ?? null) &&
    (a.choiceQuestions ?? 0) === (b.choiceQuestions ?? 0)
  );
}

// Name and subject of a template; its settings are whatever the New test page shows.
function TemplateDialog({
  open,
  onOpenChange,
  initial,
  onSave,
  saving,
  error,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: { name: string; subjectId: string | null };
  onSave: (value: { name: string; subjectId: string | null }) => void;
  saving: boolean;
  error: unknown;
  title: string;
}) {
  const t = useT();
  const { data: subjects } = useSubjects();
  const [name, setName] = useState(initial.name);
  const [subjectId, setSubjectId] = useState(initial.subjectId ?? NONE);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(initial.name);
      setSubjectId(initial.subjectId ?? NONE);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) onSave({ name: name.trim(), subjectId: subjectId === NONE ? null : subjectId });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t.tests.templates.dialogDescription}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label={t.tests.templates.name} htmlFor="template-name" hint={t.tests.templates.nameHint}>
            <Input id="template-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus placeholder={t.tests.templates.namePlaceholder} />
          </Field>
          <Field label={t.tests.templates.forSubject} hint={t.tests.templates.forSubjectHint}>
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger aria-label={t.tests.templates.forSubject}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t.tests.templates.anySubject}</SelectItem>
                {subjects?.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <InlineError>{error ? getErrorMessage(error, t.tests.templates.saveError) : null}</InlineError>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={!name.trim() || saving}>
              {saving ? t.common.saving : t.tests.templates.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Saved test set-ups, one per teacher or subject. Choosing one fills in the settings and the
 * notes for the AI (still editable). A template for the subject of the chosen notes is picked
 * automatically while nothing has been changed by hand.
 */
export function TestTemplatePicker({
  settings,
  onApply,
  subjectId,
  untouched,
}: {
  settings: TestSettings;
  onApply: (settings: TestSettings) => void;
  /** The subject of the chosen notes, when they share one. */
  subjectId: string | null;
  /** Nothing changed by hand yet: a template may be picked automatically. */
  untouched: boolean;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: templates } = useQuery({ queryKey: ["testTemplates"], queryFn: templatesApi.listTemplates });
  const { data: subjects } = useSubjects();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"new" | "edit" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const autoPicked = useRef<string | null>(null);

  const selected = templates?.find((t) => t.id === selectedId) ?? null;
  const subjectName = (id: string | null) => subjects?.find((s) => s.id === id)?.name;
  const sorted = [...(templates ?? [])].sort((a, b) => Number(b.subjectId === subjectId) - Number(a.subjectId === subjectId));

  function pick(template: templatesApi.TestTemplate | null) {
    setSelectedId(template?.id ?? null);
    if (template) onApply(template.settings);
  }

  // From a subject's notes, its template is applied straight away - unless you already changed something.
  useEffect(() => {
    if (!templates || !subjectId || !untouched || selectedId || autoPicked.current === subjectId) return;
    const matches = templates.filter((t) => t.subjectId === subjectId);
    if (matches.length === 1) {
      autoPicked.current = subjectId;
      pick(matches[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, subjectId, untouched, selectedId]);

  const save = useMutation({
    mutationFn: (value: { name: string; subjectId: string | null }) =>
      dialog === "edit" && selected
        ? templatesApi.updateTemplate(selected.id, value)
        : templatesApi.createTemplate({ ...value, settings }),
    onSuccess: (template) => {
      queryClient.invalidateQueries({ queryKey: ["testTemplates"] });
      setSelectedId(template.id);
      setDialog(null);
    },
  });

  const update = useMutation({
    mutationFn: () => templatesApi.updateTemplate(selected!.id, { settings }),
    onSuccess: (template) => {
      queryClient.invalidateQueries({ queryKey: ["testTemplates"] });
      toast({ title: t.tests.templates.updated(template.name) });
    },
    onError: (err) => toast({ title: t.tests.templates.updateError, description: getErrorMessage(err), variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: () => templatesApi.deleteTemplate(selected!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["testTemplates"] });
      setSelectedId(null);
      setConfirmDelete(false);
    },
  });

  const changed = selected ? !sameSettings(selected.settings, settings) : false;

  return (
    <div>
      {templates && templates.length === 0 ? (
        <Button variant="outline" size="sm" onClick={() => setDialog("new")}>
          {t.tests.templates.saveSettings}
        </Button>
      ) : (
        <div className="flex items-center gap-2">
          <Select value={selectedId ?? NONE} onValueChange={(v) => pick(v === NONE ? null : (templates?.find((t) => t.id === v) ?? null))}>
            <SelectTrigger className="min-w-0 flex-1 sm:max-w-80" aria-label={t.tests.templates.template}>
              <SelectValue placeholder={t.tests.templates.noTemplate} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t.tests.templates.noTemplate}</SelectItem>
              {sorted.map((tpl) => {
                const subject = subjects?.find((s) => s.id === tpl.subjectId);
                return (
                  <SelectItem key={tpl.id} value={tpl.id}>
                    <span className="flex items-center gap-2">
                      {subject && <SubjectSwatch color={subject.color} />}
                      {tpl.name}
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
          <MoreMenu
            label={t.tests.templates.actions}
            items={[
              selected && changed && { label: t.tests.templates.updateWith(selected.name), onSelect: () => update.mutate() },
              { label: t.tests.templates.saveAsNew, onSelect: () => setDialog("new") },
              selected && { label: t.tests.templates.renameOrSubject, onSelect: () => setDialog("edit") },
              selected && { label: t.tests.templates.deleteName(selected.name), onSelect: () => setConfirmDelete(true), destructive: true },
            ]}
          />
        </div>
      )}
      <p className="mt-2 text-meta text-fg-faint">
        {selected ? (
          changed ? (
            <>
              {t.tests.templates.changedFrom(selected.name)}{" "}
              <button type="button" onClick={() => update.mutate()} disabled={update.isPending} className="text-accent underline-offset-4 hover:underline">
                {t.tests.templates.updateTemplate}
              </button>
            </>
          ) : autoPicked.current && selected.subjectId === subjectId ? (
            t.tests.templates.pickedFor(subjectName(subjectId))
          ) : (
            t.tests.templates.changeBelow
          )
        ) : templates && templates.length > 0 ? (
          t.tests.templates.savedSetups
        ) : (
          t.tests.templates.keepSetup
        )}
      </p>

      <TemplateDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        initial={dialog === "edit" && selected ? { name: selected.name, subjectId: selected.subjectId } : { name: "", subjectId }}
        onSave={(value) => save.mutate(value)}
        saving={save.isPending}
        error={save.error}
        title={dialog === "edit" ? t.tests.templates.renameTitle : t.tests.templates.saveAsTitle}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t.tests.templates.deleteTitle(selected?.name ?? "")}
        description={t.tests.templates.deleteDescription}
        confirmLabel={t.tests.templates.deleteConfirm}
        onConfirm={() => remove.mutate()}
        isLoading={remove.isPending}
      />
    </div>
  );
}
