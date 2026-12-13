import { db } from "../config/firebase";
import { notify } from "./notify.service";

const collection = db.collection("adminAudit");
const users = db.collection("users");

// Every change the superadmin makes is recorded (who, what, to which account, when) and sent to the
// admin alert channel, also when it is your own: a session someone else took over shows up there.
// Automatic actions (an account suspended by the detection rules) use the actor "system".

const TITLES: Record<string, string> = {
  "user.password_reset": "Password set for an account",
  "user.reset_link": "Password reset link created",
  "user.disable": "Account disabled",
  "user.enable": "Account enabled",
  "user.end_sessions": "Account signed out everywhere",
  "user.trust": "Account marked as trusted",
  "user.untrust": "Account no longer trusted",
  "user.reset_risk": "Risk score cleared",
  "user.cancel_deletion": "Account deletion cancelled",
  "user.allow_classes": "Account allowed to create classes",
  "user.disallow_classes": "Account no longer allowed to create classes",
  "user.auto_suspend": "Account suspended automatically",
  "class.suspend": "Class suspended",
  "class.unsuspend": "Class suspension lifted",
  "class.delete": "Class deleted",
  "referral_code.create": "Referral code created",
  "referral_code.revoke": "Referral code revoked",
  "support.update": "Support request updated",
  "security.switch_off": "Emergency switch turned off",
  "security.switch_on": "Emergency switch turned back on",
  "security.auto_suspend_setting": "Automatic suspension setting changed",
  "security.announcement": "Announcement shown to everyone",
  "security.announcement_removed": "Announcement removed",
};

async function emailOf(userId: string | null): Promise<string | null> {
  if (!userId || userId === "system") return null;
  return ((await users.doc(userId).get()).data()?.email as string | undefined) ?? null;
}

export async function recordAdminAction(actorId: string, action: string, target: string | null, detail?: Record<string, unknown>) {
  const at = new Date().toISOString();
  await collection.doc().set({ actorId, action, target, detail: detail ?? null, at });
  const [actor, targetEmail] = await Promise.all([emailOf(actorId), action.startsWith("user.") ? emailOf(target) : Promise.resolve(null)]);
  notify("admin", {
    title: TITLES[action] ?? action,
    accountId: action.startsWith("user.") ? target : null,
    fields: [
      ["By", actorId === "system" ? "Automatic (detection rules)" : (actor ?? actorId)],
      ["Account", targetEmail],
      [action.startsWith("user.") ? "Account id" : "Target", target],
      ...Object.entries(detail ?? {}).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)] as [string, string]),
      ["At", at],
    ],
  });
}

export async function recentAdminActions(limit = 50) {
  const snapshot = await collection.orderBy("at", "desc").limit(limit).get();
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** What was done to one account (the account view in the admin panel). */
export async function adminActionsOn(target: string, limit = 50) {
  const snapshot = await collection.where("target", "==", target).limit(200).get();
  return snapshot.docs
    .map((d) => ({ id: d.id, ...(d.data() as { actorId: string; action: string; at: string; detail: unknown }) }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}
