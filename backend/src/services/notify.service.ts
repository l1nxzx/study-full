import { env } from "../config/env";

// Notifications for the superadmin, outside the app, in three channels with their own webhook:
//
//   major  ALERT_WEBHOOK_MAJOR_URL  an account suspended automatically, many sign-in failures on
//                                   one account, signs of a stolen session, many accounts from one
//                                   device: act now. Title in capitals, pings everyone (@here).
//   minor  ALERT_WEBHOOK_MINOR_URL  an account running into limits, a rising risk score, server
//                                   errors, account deletions and data downloads: look when you can.
//   admin  ALERT_WEBHOOK_ADMIN_URL  every admin action, also your own, and every emergency switch.
//
// A channel without its own URL uses ALERT_WEBHOOK_URL; with neither, nothing is sent. Each URL can
// be a Discord or Slack webhook, or an ntfy topic (https://ntfy.sh/<topic>, which reaches a phone).

export type Channel = "major" | "minor" | "admin";

export interface Notice {
  /** Short: what happened ("Account suspended automatically"). */
  title: string;
  /** Label and value pairs, in order; empty values are left out. */
  fields?: Array<[string, string | number | null | undefined]>;
  /** One more sentence: what to do about it. */
  hint?: string;
  /** The account it is about: the link opens it in the admin panel. */
  accountId?: string | null;
  /** The admin tab the link opens when there is no account (default: security). */
  tab?: string;
}

function urlFor(channel: Channel): string | undefined {
  const own = channel === "major" ? env.ALERT_WEBHOOK_MAJOR_URL : channel === "minor" ? env.ALERT_WEBHOOK_MINOR_URL : env.ALERT_WEBHOOK_ADMIN_URL;
  return own || env.ALERT_WEBHOOK_URL || undefined;
}

export function channelsConfigured(): Record<Channel, boolean> {
  return { major: Boolean(urlFor("major")), minor: Boolean(urlFor("minor")), admin: Boolean(urlFor("admin")) };
}

/** Where the admin panel is, for a link in the message (the first CORS origin is the app). */
function adminLink(channel: Channel, accountId?: string | null, tab?: string): string | null {
  const origin = env.CORS_ORIGIN.split(",")[0]?.trim();
  if (!origin || !/^https?:\/\//.test(origin)) return null;
  const query = accountId ? `account=${encodeURIComponent(accountId)}` : tab ? `tab=${encodeURIComponent(tab)}` : channel === "admin" ? "tab=activity" : "tab=security";
  return `${origin.replace(/\/$/, "")}/admin?${query}`;
}

function heading(channel: Channel, title: string): string {
  if (channel === "major") return `SECURITY ALERT: ${title.toUpperCase()}`;
  if (channel === "minor") return `Security notice: ${title}`;
  return `Admin action: ${title}`;
}

function lines(channel: Channel, notice: Notice): string[] {
  const out = (notice.fields ?? []).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `${k}: ${String(v).slice(0, 300)}`);
  if (notice.hint) out.push(notice.hint);
  const link = adminLink(channel, notice.accountId, notice.tab);
  if (link) out.push(link);
  return out;
}

async function post(url: string, channel: Channel, notice: Notice) {
  const host = new URL(url).hostname;
  const title = heading(channel, notice.title);
  const body = lines(channel, notice);
  let init: RequestInit;
  if (/ntfy/i.test(host)) {
    // ntfy: the title and priority as headers (urgent makes the phone ring through Do not disturb).
    init = {
      headers: {
        "content-type": "text/plain",
        Title: title,
        Priority: channel === "major" ? "urgent" : channel === "minor" ? "default" : "low",
        Tags: channel === "major" ? "rotating_light" : channel === "minor" ? "warning" : "gear",
      },
      body: body.join("\n") || title,
    };
  } else if (/discord/i.test(host)) {
    const text = [`${channel === "major" ? "@here\n" : ""}**${title}**`, ...body.map((l) => `> ${l}`)].join("\n");
    init = { headers: { "content-type": "application/json" }, body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: ["everyone"] } }) };
  } else if (/slack/i.test(host)) {
    const text = [`${channel === "major" ? "<!here> " : ""}*${title}*`, ...body.map((l) => `> ${l}`)].join("\n");
    init = { headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) };
  } else {
    const text = [title, ...body].join("\n");
    init = { headers: { "content-type": "application/json" }, body: JSON.stringify({ content: text, text, channel, title, lines: body }) };
  }
  await fetch(url, { method: "POST", ...init, signal: AbortSignal.timeout(5000) });
}

/** Sends the notice to its channel. Never throws: a failed alert must not break the request. */
export function notify(channel: Channel, notice: Notice): void {
  const url = urlFor(channel);
  if (!url) return;
  void post(url, channel, notice).catch((err) => console.error(`Could not send the ${channel} alert:`, err));
}
