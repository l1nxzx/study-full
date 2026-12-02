import { useMemo, type ReactNode } from "react";
import { NoteAssetsContext, type NoteAssets, type NoteImage } from "@/components/notes/figure/noteAssetsContext";
import type { Attachment } from "@/types";

// The pictures a note shows are its uploaded image files. A figure names one by id, and the
// address comes from the note's attachments, which the server signs afresh whenever the note
// is loaded (the Markdown never holds an address that could expire).
export function NoteAssetsProvider({ attachments, children }: { attachments: Attachment[]; children: ReactNode }) {
  const value = useMemo<NoteAssets>(() => {
    const images = new Map<string, NoteImage>();
    for (const a of attachments) {
      if (a.fileType.startsWith("image/")) images.set(a.id, { url: a.url, width: a.width ?? null, height: a.height ?? null });
    }
    return { resolveImage: (id) => images.get(id) };
  }, [attachments]);
  return <NoteAssetsContext value={value}>{children}</NoteAssetsContext>;
}
