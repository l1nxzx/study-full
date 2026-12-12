import { db } from "../config/firebase";

// Accounts whose shared notes and tests nobody else can open for now: disabled (suspended by the
// superadmin or automatically) or waiting to be deleted (services/account.service.ts). Kept in
// memory, read again every 5 minutes, and changed at once by the code that disables, enables,
// schedules or cancels a deletion. Checked synchronously where access to shared things is decided
// (sharing.service.ts roleFor, tests.service.ts).

const hidden = new Set<string>();
let loadedAt = 0;
let loading: Promise<void> | null = null;

async function load() {
  const [disabled, leaving] = await Promise.all([
    db.collection("users").where("disabled", "==", true).select().get(),
    db.collection("users").where("deletion.requestedAt", ">", "").select().get(),
  ]);
  hidden.clear();
  for (const d of [...disabled.docs, ...leaving.docs]) hidden.add(d.id);
  loadedAt = Date.now();
}

/** Loads the list when it is older than 5 minutes (call before isHiddenOwner in a request). */
export async function refreshHiddenOwners(): Promise<void> {
  if (Date.now() - loadedAt < 5 * 60_000) return;
  loading ??= load().finally(() => (loading = null));
  await loading.catch((err) => console.error("Could not load hidden owners:", err));
}

export function isHiddenOwner(userId: string | undefined | null): boolean {
  return Boolean(userId && hidden.has(userId));
}

export function setHiddenOwner(userId: string, isHidden: boolean): void {
  if (isHidden) hidden.add(userId);
  else hidden.delete(userId);
}
