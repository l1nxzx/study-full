import axios from "axios";
import { getLocale, tr } from "@/i18n";
import type { ApiError } from "@/types";

export const TOKEN_STORAGE_KEY = "study.token";

// VITE_API_URL is the backend origin (e.g. https://study-full.onrender.com). When unset,
// requests go to /api on the current origin, which Vite proxies to the local backend.
const apiOrigin = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "").replace(/\/api$/, "");

// Sent after a request that may have used the AI allowance, so what is shown as left is read again.
export const AI_USED_EVENT = "study:ai-used";
const AI_REQUEST = /^\/(ai\/(?!usage)|tests(\/[^/]+\/retry)?$|test-attempts\/[^/]+\/(submit|regrade)$)/;
function announceAiUse(config?: { method?: string; url?: string }) {
  if (config?.method?.toLowerCase() === "post" && config.url && AI_REQUEST.test(config.url)) {
    window.dispatchEvent(new Event(AI_USED_EVENT));
  }
}

export const apiClient = axios.create({
  baseURL: `${apiOrigin}/api`,
});

// This device, for the server's abuse detection (backend services/detection.service.ts): a random
// id kept on the device, its time zone and screen size. Described in the Privacy policy.
const DEVICE_KEY = "study.device";
function deviceId(): string | null {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}
function clientHeaders(): Record<string, string> {
  const out: Record<string, string> = {};
  const id = deviceId();
  if (id) out["X-Device-Id"] = id;
  try {
    out["X-Client-Tz"] = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // no time zone
  }
  out["X-Client-Screen"] = `${window.screen.width}x${window.screen.height}@${Math.round(window.devicePixelRatio * 100) / 100}`;
  return out;
}

apiClient.interceptors.request.use((config) => {
  for (const [k, v] of Object.entries(clientHeaders())) config.headers[k] = v;
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // The server answers its messages (errors) in the interface's language.
  config.headers["Accept-Language"] = getLocale();
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    announceAiUse(response.config);
    return response;
  },
  (error) => {
    announceAiUse(error.config);
    if (error.response?.status === 401 && !/\/auth\/(login|restore)/.test(error.config?.url ?? "")) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      // A shared link (or a class invite) stays open for a visitor whose saved session ran out: it is shown as to anyone without an account.
      if (window.location.pathname !== "/login" && !window.location.pathname.startsWith("/s/") && !window.location.pathname.startsWith("/join/")) {
        window.location.href = "/login";
      }
    }
    // A disabled account is signed out everywhere, with the reason shown on the sign-in page.
    if (error.response?.data?.error?.code === "ACCOUNT_DISABLED" && !/\/auth\/(login|restore)/.test(error.config?.url ?? "")) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      // The server's own words (suspended automatically says so), shown on the sign-in page.
      try {
        sessionStorage.setItem("study.disabledMessage", String(error.response.data.error.message ?? ""));
      } catch {
        // storage unavailable: the general sentence is shown
      }
      window.location.href = "/login?reason=disabled";
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(error: unknown, fallback = tr().common.somethingWentWrong): string {
  if (axios.isAxiosError<ApiError>(error)) {
    return error.response?.data?.error?.message ?? fallback;
  }
  return fallback;
}
