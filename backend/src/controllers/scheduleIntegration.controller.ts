import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as scheduleIntegrationService from "../services/scheduleIntegration.service";
import { syncUserSchedule } from "../services/icsSync.service";
import { translateMessage } from "../i18n/errors";
import * as classTimetable from "../services/classTimetable.service";

function toFetchableUrl(icsUrl: string): string {
  return icsUrl.replace(/^webcal:\/\//i, "https://");
}

export const getStatus = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const [integration, classId, classOptions] = await Promise.all([
    scheduleIntegrationService.getIntegration(userId),
    classTimetable.timetableClassFor(userId),
    classTimetable.timetableOptions(userId),
  ]);
  // Which timetable is shown: a class's (classSource) or your own link; and the classes you could pick.
  const classSource = classId ? await classTimetable.classSourceStatus(userId, classId) : null;
  const extra = {
    classSource: classSource ? { ...classSource, syncError: classSource.syncError ? translateMessage(classSource.syncError, req) : null } : null,
    classOptions,
  };

  if (!integration) {
    return res.json({ connected: false, sourceHost: null, lastSyncAt: null, lastSyncStatus: null, lastSyncError: null, ...extra });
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
    ...extra,
  });
});

export const connect = asyncHandler(async (req: Request, res: Response) => {
  await scheduleIntegrationService.saveIntegration(req.user!.userId, req.body.icsUrl);
  const result = await syncUserSchedule(req.user!.userId);

  if (!result.ok) {
    // Keep the connection saved even if the first sync fails (e.g. a typo'd URL should
    // still be visible/editable) but surface the failure clearly.
    throw AppError.badRequest(result.error || "Could not sync this calendar. Double-check the URL.", "SYNC_FAILED");
  }

  res.status(201).json({ connected: true });
});

export const syncNow = asyncHandler(async (req: Request, res: Response) => {
  const result = await syncUserSchedule(req.user!.userId);
  if (!result.ok) {
    throw AppError.serviceUnavailable(result.error || "Could not sync right now.", "SYNC_FAILED");
  }
  res.json({ ok: true });
});

export const disconnect = asyncHandler(async (req: Request, res: Response) => {
  await scheduleIntegrationService.disconnectIntegration(req.user!.userId);
  res.status(204).send();
});

// Which timetable to show: "personal" (your own link) or a class you're in.
export const setSource = asyncHandler(async (req: Request, res: Response) => {
  await classTimetable.setTimetableSource(req.user!.userId, req.body.source);
  res.status(204).send();
});
