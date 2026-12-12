import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/AppError";
import { env } from "../config/env";
import { recordAppError, recordError, recordEvent } from "../services/security.service";
import { translateFieldErrors, translateMessage } from "../i18n/errors";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: { code: "ROUTE_NOT_FOUND", message: translateMessage(`No route for ${req.method} ${req.path}`, req) },
  });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    // Limits hit and forbidden actions are noted for the superadmin (services/security.service.ts).
    recordAppError(err, req);
    return res.status(err.statusCode).json({ error: { code: err.code, message: translateMessage(err.message, req) } });
  }

  if (err instanceof ZodError) {
    // A calendar link that isn't EduPage's: worth noting (it's how someone would probe the server).
    if (req.originalUrl.includes("/schedule-integration/connect") && err.issues.some((i) => i.message.includes("EduPage"))) {
      recordEvent("bad_calendar_link", req, typeof req.body?.icsUrl === "string" ? req.body.icsUrl : undefined);
    }
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: translateMessage("Request validation failed", req),
        details: translateFieldErrors(err.flatten().fieldErrors, req),
      },
    });
  }

  console.error(err);
  recordError(err, req);

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: translateMessage("Something went wrong", req),
      ...(env.isProduction ? {} : { debug: err instanceof Error ? err.message : String(err) }),
    },
  });
}
