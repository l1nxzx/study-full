import { createContext, useContext } from "react";

// Opens the "Add your timetable" window (components/timetable/TimetablePrompt.tsx) from anywhere.
export const TimetablePromptContext = createContext<() => void>(() => undefined);

export function useOpenTimetablePrompt() {
  return useContext(TimetablePromptContext);
}
