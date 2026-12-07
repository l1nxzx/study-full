// A per-user copy of a list, kept in server memory. Lists are read on almost every page, and a
// personal app's lists change only when the user changes them, so the copy is kept until a write
// to the same data clears it: `afterWrite` runs a write and clears the copy when it finishes
// (also when it fails). Only the single server process holds these copies, and every write goes
// through it, so a copy is never stale for a change made in the app.
const MAX_USERS = 300;
const IDLE_MS = 30 * 60_000;

export function userCache<T>(onWrite?: (userId: string) => void) {
  // The promise itself is stored, so readers that start during a write share one load, and a
  // load that was in flight when a write cleared the copy never fills it again.
  // With many accounts, memory is bounded: the copy of someone not seen for a while is dropped
  // (it is read again when they come back), and at most MAX_USERS copies are kept, least recently
  // used first out (a Map keeps insertion order; a read moves the user to the end).
  const loads = new Map<string, Promise<T>>();
  const lastUsed = new Map<string, number>();

  function invalidate(userId: string): void {
    loads.delete(userId);
    lastUsed.delete(userId);
  }

  function get(userId: string, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const existing = loads.get(userId);
    if (existing && now - (lastUsed.get(userId) ?? 0) < IDLE_MS) {
      loads.delete(userId);
      loads.set(userId, existing);
      lastUsed.set(userId, now);
      return existing;
    }
    const loading = load();
    loads.set(userId, loading);
    lastUsed.set(userId, now);
    while (loads.size > MAX_USERS) {
      const oldest = loads.keys().next().value as string;
      invalidate(oldest);
    }
    loading.catch(() => {
      if (loads.get(userId) === loading) loads.delete(userId);
    });
    return loading;
  }

  async function afterWrite<R>(userId: string, write: () => Promise<R>): Promise<R> {
    try {
      return await write();
    } finally {
      invalidate(userId);
      onWrite?.(userId);
    }
  }

  return { get, invalidate, afterWrite };
}
