import { addDays, claimTaskIdentity, claimTaskKey, formatAgorot, plural, todayIso } from "@/lib/engines";
import type { TenantContext } from "@/server/dal/_shared";
import { listClaims } from "@/server/dal/claims";
import { listUnallocatedPayments } from "@/server/dal/payments";
import { listTasks } from "@/server/dal/tasks";
import { evaluateNotificationRules } from "./notifications";

export type HomeAction = {
  id: string;
  kind: string;
  titleHe: string;
  bodyHe: string;
  link: string;
  priority: "high" | "normal";
  dueOn: string | null;
  /** identity of the (entity, reason) behind the card; equals the system task key, so cards and tasks about the same thing collapse */
  key?: string;
};

/**
 * "What needs me now": the top actions for the home screen, merged from the notification rules (computed live),
 * claims waiting to be submitted, tasks due within 3 days and money that arrived but was not identified.
 */
export async function getWhatNeedsMeNow(ctx: TenantContext, now: Date = new Date(), limit = 7): Promise<HomeAction[]> {
  const today = todayIso(now);
  const [candidates, ready, tasks, unallocated] = await Promise.all([
    evaluateNotificationRules(ctx, now),
    listClaims(ctx, { status: "ready", limit: 100 }),
    listTasks(ctx, { status: ["open", "snoozed"], dueOnOrBefore: addDays(today, 3), limit: 100 }),
    listUnallocatedPayments(ctx),
  ]);
  // Due tasks already appear as task cards below; their reminder notification would duplicate them.
  const actions: HomeAction[] = candidates.filter((c) => c.kind !== "task_due").map((c) => ({ id: c.dedupeKey, kind: c.kind, titleHe: c.titleHe, bodyHe: c.bodyHe, link: c.link, priority: c.priority, dueOn: c.dueOn, key: c.taskKey ?? `notif:${c.dedupeKey}` }));
  if (ready.length > 0) {
    actions.push({
      id: "ready_claims",
      kind: "ready_to_submit",
      titleHe: "בקשות מוכנות להגשה",
      bodyHe: `${ready.length} ${plural(ready.length, "בקשה מוכנה", "בקשות מוכנות")} להגשה באזור האישי.`,
      link: "/submissions",
      priority: "normal",
      dueOn: null,
    });
  }
  // One card per (claim, reason): the live rule candidate wins over a stored task about the same thing.
  const covered = new Set(actions.map((a) => a.key));
  for (const t of tasks) {
    const id = claimTaskIdentity(t.systemKey);
    if (t.systemKey && (covered.has(t.systemKey) || (id && covered.has(claimTaskKey(id.claimId, id.reason))))) continue;
    const claimId = t.relatedType === "claim" && t.relatedId ? t.relatedId : id?.claimId;
    actions.push({ id: `task:${t.id}`, kind: "task", titleHe: t.title, bodyHe: t.description ?? "", link: claimId ? `/claims/${claimId}` : t.relatedType === "provider" && t.relatedId ? `/providers/${t.relatedId}` : t.relatedType === "expense" && t.relatedId ? `/receipts/${t.relatedId}` : "/tasks", key: t.systemKey ?? undefined, priority: t.priority === "high" || (t.dueOn !== null && t.dueOn < today) ? "high" : "normal", dueOn: t.dueOn });
  }
  const unidentified = unallocated.reduce((s, p) => s + p.unallocatedAgorot, 0);
  if (unidentified > 0) {
    actions.push({
      id: "unallocated",
      kind: "unallocated_money",
      titleHe: "כסף שנכנס ולא זוהה",
      bodyHe: `נכנסו ${formatAgorot(unidentified)} שעדיין לא שויכו לבקשה. אפשר לשייך אותם בכמה לחיצות.`,
      link: "/money",
      priority: "normal",
      dueOn: null,
    });
  }
  const rank = (a: HomeAction) => (a.priority === "high" ? 0 : 1);
  return actions
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a) - rank(y.a) || (x.a.dueOn ?? "9999").localeCompare(y.a.dueOn ?? "9999") || x.i - y.i)
    .map((x) => x.a)
    .slice(0, limit);
}
