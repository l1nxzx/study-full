import { createContext, use } from "react";

export interface NoteImage {
  url: string;
  width: number | null;
  height: number | null;
}

export interface NoteAssets {
  resolveImage: (id: string) => NoteImage | undefined;
}

export const NoteAssetsContext = createContext<NoteAssets>({ resolveImage: () => undefined });

export function useNoteAssets(): NoteAssets {
  return use(NoteAssetsContext);
}
