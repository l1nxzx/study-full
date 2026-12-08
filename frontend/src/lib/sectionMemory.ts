// Going back to the note you had open. Tapping Notes in the sidebar or bottom bar after a quick
// look elsewhere (the schedule, a task) opens the note you left, not the list you'd have to find
// it in again. After RETURN_WITHIN_MS away it opens the list as usual, like starting afresh.
//
// Only the last place inside Notes is remembered: a note (reading, the notebook or its history)
// or a shared note. Opening the Notes list or a new note yourself forgets it, so the list is what
// you get back to then. Tapping Notes while already in Notes always opens the list.

const RETURN_WITHIN_MS = 15 * 60_000;
const STORAGE_KEY = "study.lastNote";

const NOTES_SECTION = /^\/(notes(\/|$)|shared\/)/;
const A_NOTE = /^\/(notes\/(?!new$)[^/]+(\/(read|history))?|shared\/[^/]+)$/;

interface Remembered {
  path: string;
  /** When Notes was left (ms); null while still in it. */
  leftAt: number | null;
}

function read(): Remembered | null {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as Remembered | null;
  } catch {
    return null;
  }
}

function write(value: Remembered | null) {
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode without storage: nothing is remembered.
  }
}

/** Called on every navigation (App.tsx). */
export function trackSectionLocation(pathname: string) {
  if (NOTES_SECTION.test(pathname)) {
    write(A_NOTE.test(pathname) ? { path: pathname, leftAt: null } : null);
    return;
  }
  const last = read();
  if (last && last.leftAt === null) write({ ...last, leftAt: Date.now() });
}

/** Where a tap on a section's nav entry should go: the remembered note, or null for the section itself. */
export function sectionReturnPath(to: string): string | null {
  if (to !== "/notes") return null;
  const last = read();
  if (!last || last.leftAt === null) return null;
  if (Date.now() - last.leftAt > RETURN_WITHIN_MS) {
    write(null);
    return null;
  }
  return last.path;
}
