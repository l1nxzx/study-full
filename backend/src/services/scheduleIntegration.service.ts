import type { Timestamp } from "firebase-admin/firestore";
import { db, FieldValue } from "../config/firebase";

// One doc per user (docId == userId) - a personal app only ever has one calendar
// subscription per person, so there's no need for a separate id/list layer.
const collection = db.collection("scheduleIntegrations");

export interface ScheduleIntegrationRecord {
  userId: string;
  icsUrl: string;
  connected: boolean;
  lastSyncAt: Timestamp | null;
  lastSyncStatus: "ok" | "error" | null;
  lastSyncError: string | null;
  /** The usual week seen in earlier syncs, for spotting lessons EduPage left out (utils/missingLessons.ts). */
  usual?: Record<string, unknown>;
}

export async function getIntegration(userId: string): Promise<ScheduleIntegrationRecord | null> {
  const doc = await collection.doc(userId).get();
  return doc.exists ? (doc.data() as ScheduleIntegrationRecord) : null;
}

export async function saveIntegration(userId: string, icsUrl: string): Promise<void> {
  const ref = collection.doc(userId);
  const existing = await ref.get();

  await ref.set(
    {
      userId,
      icsUrl,
      connected: true,
      updatedAt: FieldValue.serverTimestamp(),
      ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
    },
    { merge: true }
  );
}

export async function disconnectIntegration(userId: string): Promise<void> {
  await collection.doc(userId).set({ connected: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function recordSyncResult(userId: string, status: "ok" | "error", error?: string): Promise<void> {
  await collection.doc(userId).set(
    {
      lastSyncAt: FieldValue.serverTimestamp(),
      lastSyncStatus: status,
      lastSyncError: error ?? null,
    },
    { merge: true }
  );
}

// Used by the periodic sync loop - only equality filters, so this never needs a
// Firestore composite index. Returns when each calendar was last synced (ms, or null).
export async function listConnectedIntegrations(): Promise<{ userId: string; lastSyncAtMs: number | null }[]> {
  const snapshot = await collection.where("connected", "==", true).get();
  return snapshot.docs.map((doc) => {
    const lastSyncAt = doc.data().lastSyncAt as { toMillis?: () => number; _seconds?: number } | null | undefined;
    const ms = lastSyncAt?.toMillis ? lastSyncAt.toMillis() : lastSyncAt?._seconds ? lastSyncAt._seconds * 1000 : null;
    return { userId: doc.id, lastSyncAtMs: ms };
  });
}

/** The usual week (used only when you have no regular weekly classes). */
export async function saveUsualWeek(userId: string, usual: Record<string, unknown>): Promise<void> {
  await collection.doc(userId).set({ usual }, { merge: true });
}
