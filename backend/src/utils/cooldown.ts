import { AppError } from "./AppError";

// "At most once per N minutes per account", in memory (the server is a single process). For
// actions that do real work outside: reading a timetable link fetches it from EduPage and writes
// every lesson.

export function cooldown(minutes: number) {
  const last = new Map<string, number>();
  return {
    /** Throws when the account did it less than `minutes` ago; otherwise marks it done now. */
    take(userId: string) {
      const now = Date.now();
      const since = now - (last.get(userId) ?? 0);
      if (since < minutes * 60_000) {
        const wait = Math.ceil((minutes * 60_000 - since) / 60_000);
        throw new AppError(429, "SYNC_COOLDOWN", `The timetable was read a moment ago. Try again in ${wait} min.`);
      }
      if (last.size > 10_000) last.clear();
      last.set(userId, now);
    },
    /** When the account may do it again (ISO), or null if it may now. */
    nextAt(userId: string): string | null {
      const at = (last.get(userId) ?? 0) + minutes * 60_000;
      return at > Date.now() ? new Date(at).toISOString() : null;
    },
    /** A failed attempt doesn't count. */
    release(userId: string) {
      last.delete(userId);
    },
  };
}
