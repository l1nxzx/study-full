import * as scheduleIntegrationService from "../services/scheduleIntegration.service";
import { syncUserSchedule } from "../services/icsSync.service";
import * as classTimetable from "../services/classTimetable.service";

// A school timetable changes rarely; one sync a day per calendar is enough. The loop checks
// hourly and syncs only calendars last synced more than 23 hours ago, so a restart (or a
// Render wake-up) does not sync again straight away.
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const SYNC_EVERY_MS = 23 * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 10_000; // let the server finish booting first

async function syncDueSchedules(): Promise<void> {
  let integrations: Awaited<ReturnType<typeof scheduleIntegrationService.listConnectedIntegrations>>;
  try {
    integrations = await scheduleIntegrationService.listConnectedIntegrations();
  } catch (err) {
    console.error("Could not list connected schedule integrations:", err);
    return;
  }

  const now = Date.now();
  // Class timetables are read more often (every 3 hours), so EduPage's changes reach the class soon.
  try {
    for (const { classId, syncedAtMs } of await classTimetable.listEnabledTimetables()) {
      if (syncedAtMs !== null && now - syncedAtMs < classTimetable.SYNC_EVERY_MS) continue;
      await classTimetable.syncClassTimetable(classId).catch((err) => console.error(`Class timetable sync failed for ${classId}:`, err));
    }
  } catch (err) {
    console.error("Could not list class timetables:", err);
  }
  for (const { userId, lastSyncAtMs } of integrations) {
    if (lastSyncAtMs !== null && now - lastSyncAtMs < SYNC_EVERY_MS) continue;
    try {
      await syncUserSchedule(userId);
    } catch (err) {
      console.error(`Schedule sync failed for user ${userId}:`, err);
    }
  }
}

// Personal single-instance app - a plain interval is all that's needed, no job queue.
export function startScheduleSyncLoop(): void {
  setTimeout(syncDueSchedules, INITIAL_DELAY_MS);
  setInterval(syncDueSchedules, CHECK_INTERVAL_MS);
}
