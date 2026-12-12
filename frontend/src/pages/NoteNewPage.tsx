import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { getErrorMessage } from "@/api/client";
import { Page } from "@/components/layout/PageHeader";
import { NoteEditor, type NoteEditorValues } from "@/components/notes/NoteEditor";
import { useCreateNote } from "@/hooks/useNotes";
import { useT } from "@/i18n";
import { todayISO } from "@/lib/date";

export function NoteNewPage() {
  const t = useT();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const createNote = useCreateNote();
  const [error, setError] = useState<string | null>(null);

  const initialValues: NoteEditorValues = {
    title: "",
    subjectId: searchParams.get("subjectId") || "",
    sessionId: searchParams.get("sessionId") || null,
    date: searchParams.get("date") || todayISO(),
    contentMarkdown: "",
  };

  async function handleSubmit(values: NoteEditorValues) {
    setError(null);
    try {
      const note = await createNote.mutateAsync(values);
      navigate(`/notes/${note.id}`);
    } catch (err) {
      setError(getErrorMessage(err, t.notes.newNote.createFailed));
    }
  }

  return (
    <Page width="wide">
      <NoteEditor
        heading={t.notes.newNote.heading}
        initialValues={initialValues}
        onSubmit={handleSubmit}
        onCancel={() => navigate(-1)}
        isSubmitting={createNote.isPending}
        submitLabel={t.notes.newNote.submit}
        error={error}
        firstTimeGuide
      />
    </Page>
  );
}
