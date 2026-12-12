import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import routes from "./routes";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { apiRateLimiter } from "./middleware/rateLimit";
import { publicStatus, switchesOff } from "./services/security.service";
import { AppError } from "./utils/AppError";

const app = express();

app.set("trust proxy", 1);

app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN,
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(morgan(env.isProduction ? "combined" : "dev"));
app.use(apiRateLimiter);

app.get(["/health", "/api/health"], (_req, res) => {
  res.json({ status: "ok", aiEnabled: env.aiEnabled });
});

// What is switched off for everyone and the announcement, for the banner in the app (no account needed:
// the sign-up page shows it too).
app.get("/api/status", async (_req, res, next) => {
  try {
    res.json(await publicStatus());
  } catch (err) {
    next(err);
  }
});

// Read-only mode (an emergency switch): every change refused, except signing in, study-time
// updates and the admin's own area, so the superadmin can work and switch it back.
app.use("/api", async (req, _res, next) => {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  if (/^\/(auth\/login|auth\/restore|auth\/accept-terms|admin|activity)/.test(req.path)) return next();
  try {
    if ((await switchesOff()).writes) return next(new AppError(503, "SWITCHED_OFF", "This is turned off for a moment. Try again later."));
    next();
  } catch (err) {
    next(err);
  }
});
app.use("/api", routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
