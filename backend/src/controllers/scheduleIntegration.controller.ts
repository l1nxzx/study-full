import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as scheduleIntegrationService from "../services/scheduleIntegration.service";
import { syncUserSchedule } from "../services/icsSync.service";
import { translateMessage } from "../i18n/errors";
import { cooldown } from "../utils/cooldown";

function toFetchableUrl(icsUrl: string): string {
  return icsUrl.replace(/^webcal:\/\//i, "https://");
}

// Reading the timetable fetches it from EduPage and writes every lesson: once per 10 minutes per
// account (connecting a new link counts too, but a failed attempt doesn't).
const readTimetable = cooldown(10);

export const getStatus = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const integration = await scheduleIntegrationService.getIntegration(userId);

  if (!integration) {
    return res.json({ connected: false, sourceHost: null, lastSyncAt: null, lastSyncStatus: null, lastSyncError: null, nextReadAt: readTimetable.nextAt(userId) });
  }

  let sourceHost: string | null = null;
  try {
    sourceHost = new URL(toFetchableUrl(integration.icsUrl)).host;
  } catch {
    sourceHost = null;
  }

  res.json({
    connected: Boolean(integration.connected),
    sourceHost,
    lastSyncAt: integration.lastSyncAt ? integration.lastSyncAt.toDate().toISOString() : null,
    lastSyncStatus: integration.lastSyncStatus ?? null,
    // Stored in English; shown in the request's language (the stored text is left as it is).
    lastSyncError: integration.lastSyncError ? translateMessage(integration.lastSyncError, req) : null,
    // Reading it again by hand (sync, read the regular week again) is possible from then on.
    nextReadAt: readTimetable.nextAt(userId),
  });
});


export const connect = asyncHandler(async (req: Request, res: Response) => {
  readTimetable.take(req.user!.userId);
  await scheduleIntegrationService.saveIntegration(req.user!.userId, req.body.icsUrl);
  const result = await syncUserSchedule(req.user!.userId);
  if (!result.ok) readTimetable.release(req.user!.userId);

  if (!result.ok) {
    // Keep the connection saved even if the first sync fails (e.g. a typo'd URL should
    // still be visible/editable) but surface the failure clearly.
    throw AppError.badRequest(result.error || "Could not sync this calendar. Double-check the URL.", "SYNC_FAILED");
  }

  res.status(201).json({ connected: true });
});

export const syncNow = asyncHandler(async (req: Request, res: Response) => {
  readTimetable.take(req.user!.userId);
  const result = await syncUserSchedule(req.user!.userId);
  if (!result.ok) {
    readTimetable.release(req.user!.userId);
    throw AppError.serviceUnavailable(result.error || "Could not sync right now.", "SYNC_FAILED");
  }
  res.json({ ok: true });
});

export const disconnect = asyncHandler(async (req: Request, res: Response) => {
  await scheduleIntegrationService.disconnectIntegration(req.user!.userId);
  res.status(204).send();
});


// Make the subjects and regular week again from the timetable (Settings > Regular classes).
export const rebuildRegularWeek = asyncHandler(async (req: Request, res: Response) => {
  readTimetable.take(req.user!.userId);
  const result = await syncUserSchedule(req.user!.userId, { rebuildRegularWeek: true });
  if (!result.ok) readTimetable.release(req.user!.userId);
  if (!result.ok) throw AppError.serviceUnavailable(result.error || "Could not sync right now.", "SYNC_FAILED");
  res.json({ ok: true });
});
