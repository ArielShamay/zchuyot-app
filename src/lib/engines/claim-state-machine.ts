import { addDays, type IsoDate } from "./dates";
import type { ClaimStatus } from "./types";

export const CLAIM_STATUS_LABEL_HE: Record<ClaimStatus, string> = {
  draft: "טיוטה",
  ready: "מוכנה להגשה",
  submitted: "הוגשה",
  in_review: "בטיפול",
  needs_completion: "נדרשת השלמה",
  approved: "אושרה",
  partially_paid: "שולמה חלקית",
  paid: "שולמה",
  closed: "נסגרה",
  rejected: "נדחתה",
  appealed: "בערעור",
};

export const NEXT_STEP_HE: Record<ClaimStatus, string> = {
  draft: "להשלים מסמכים חסרים",
  ready: "להגיש באזור האישי",
  submitted: "להמתין לטיפול באגף",
  in_review: "להמתין",
  needs_completion: "לבצע את ההשלמה שהאגף ביקש",
  approved: "להמתין לתלוש הקרוב",
  partially_paid: "לבדוק את סיבת הפער",
  paid: "אין צורך בפעולה",
  closed: "אין צורך בפעולה",
  rejected: "להחליט אם לקבל, להשיג או לערער",
  appealed: "לעקוב אחרי הערעור",
};

export const TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  draft: ["ready", "submitted", "closed"],
  ready: ["draft", "submitted", "closed"],
  submitted: ["in_review", "needs_completion", "approved", "rejected", "partially_paid", "paid", "closed"],
  in_review: ["needs_completion", "approved", "rejected", "partially_paid", "paid", "closed"],
  needs_completion: ["submitted", "in_review", "approved", "rejected", "closed"],
  approved: ["partially_paid", "paid", "rejected", "closed"],
  partially_paid: ["paid", "closed", "in_review"],
  paid: ["closed", "partially_paid", "approved"],
  rejected: ["appealed", "submitted", "closed"],
  appealed: ["in_review", "approved", "rejected", "partially_paid", "paid", "closed"],
  closed: ["in_review"],
};

/** Statuses in which money is still expected ("בדרך"). */
export const IN_TRANSIT_STATUSES: readonly ClaimStatus[] = ["submitted", "in_review", "needs_completion", "approved", "partially_paid", "appealed"];
/** Statuses in which the money is still on its way, so "the money arrived" makes sense (incl. needs_completion). */
export const AWAITING_MONEY: readonly ClaimStatus[] = ["submitted", "in_review", "needs_completion", "approved", "partially_paid", "appealed"];
/** Statuses in which a payment allocation is accepted and may change the status. */
export const PAYABLE_STATUSES: readonly ClaimStatus[] = ["submitted", "in_review", "needs_completion", "approved", "partially_paid", "paid", "appealed"];

export type TransitionContext = {
  expenseCount: number;
  /** total allocated to the claim so far */
  allocatedAgorot?: number;
  expectedAgorot?: number | null;
  requestedAgorot?: number;
  gapReason?: string | null;
  note?: string | null;
};

export type GuardResult = { ok: true } | { ok: false; reasonHe: string };

export function canTransition(from: ClaimStatus, to: ClaimStatus, ctx: TransitionContext): GuardResult {
  if (from === to) return { ok: false, reasonHe: "הבקשה כבר במצב הזה." };
  if (!TRANSITIONS[from].includes(to)) {
    return { ok: false, reasonHe: `אי אפשר לעבור מ"${CLAIM_STATUS_LABEL_HE[from]}" ל"${CLAIM_STATUS_LABEL_HE[to]}".` };
  }
  if ((to === "ready" || to === "submitted") && ctx.expenseCount < 1) {
    return { ok: false, reasonHe: "כדי להגיש צריך לצרף לבקשה לפחות הוצאה אחת." };
  }
  if (to === "rejected" && !(ctx.note ?? "").trim()) {
    return { ok: false, reasonHe: "כדאי לרשום את סיבת הדחייה, כדי שנוכל לעזור בהחלטה על ההמשך." };
  }
  if ((to === "paid" || to === "partially_paid") && (ctx.allocatedAgorot ?? 0) <= 0) {
    return { ok: false, reasonHe: "כדי לסמן תשלום צריך קודם לשייך אליו תשלום שהתקבל." };
  }
  if (to === "closed") {
    const allocated = ctx.allocatedAgorot ?? 0;
    const target = ctx.expectedAgorot ?? ctx.requestedAgorot ?? 0;
    if (allocated < target && !ctx.gapReason) {
      return { ok: false, reasonHe: "נשאר פער בין הצפי לבין מה שהתקבל. כדאי לבחור את סיבת הפער לפני סגירה." };
    }
  }
  return { ok: true };
}

export type TransitionEffect =
  | { type: "set_submitted_at" }
  | { type: "mark_expenses"; status: "pending_submission" | "in_claim" | "rejected" }
  | { type: "start_timer"; timer: "unpaid_45d"; dueOn: IsoDate }
  | { type: "create_task"; systemKey: string; titleHe: string; dueOn: IsoDate; priority: "low" | "normal" | "high" }
  | { type: "resolve_tasks"; systemKeyPrefix: string };

/** Reasons for which a claim can own ONE open automatic task. Both the transition effects and the notification rules key off this. */
export type ClaimTaskReason = "completion" | "appeal" | "balance" | "unpaid";

/** The single idempotency key of the automatic task for (claim, reason). No dates in it: one open task per reason. */
export function claimTaskKey(claimId: string, reason: ClaimTaskReason): string {
  return `claim:${claimId}:${reason}`;
}

/**
 * Maps any system task key (current or legacy: dated transition keys, `notif:` rule keys) to its (claim, reason) identity.
 * Returns null for keys that are not about a claim. Used to merge duplicates left behind by older versions.
 */
export function claimTaskIdentity(systemKey: string | null): { claimId: string; reason: ClaimTaskReason } | null {
  if (!systemKey) return null;
  let m = /^claim:([^:]+):(completion|appeal|balance|unpaid)(?::.*)?$/.exec(systemKey);
  if (m) return { claimId: m[1], reason: m[2] as ClaimTaskReason };
  m = /^notif:claim_unpaid_45d:([^:]+)(?::.*)?$/.exec(systemKey);
  if (m) return { claimId: m[1], reason: "unpaid" };
  m = /^notif:claim_balance_30d:([^:]+)(?::.*)?$/.exec(systemKey);
  if (m) return { claimId: m[1], reason: "balance" };
  m = /^notif:completion_untouched:([^:]+)(?::.*)?$/.exec(systemKey);
  if (m) return { claimId: m[1], reason: "completion" };
  return null;
}

export const UNPAID_DAYS = 45;
export const COMPLETION_REMINDER_DAYS = 3;
export const APPEAL_DEADLINE_DAYS = 30;
export const BALANCE_FOLLOWUP_DAYS = 30;

/** Side effects the service layer must apply after a valid transition. Pure: today is injected. */
export function transitionEffects(claimId: string, from: ClaimStatus, to: ClaimStatus, today: IsoDate): TransitionEffect[] {
  const fx: TransitionEffect[] = [];
  const key = (reason: ClaimTaskReason) => claimTaskKey(claimId, reason);
  if (to === "submitted") {
    if (from === "draft" || from === "ready" || from === "rejected") fx.push({ type: "set_submitted_at" });
    fx.push({ type: "mark_expenses", status: "in_claim" });
    fx.push({ type: "start_timer", timer: "unpaid_45d", dueOn: addDays(today, UNPAID_DAYS) });
    fx.push({ type: "resolve_tasks", systemKeyPrefix: key("completion") });
  }
  if (to === "ready" || to === "draft") fx.push({ type: "mark_expenses", status: "pending_submission" });
  if (to === "needs_completion") {
    fx.push({
      type: "create_task",
      systemKey: key("completion"),
      titleHe: "לבצע את ההשלמה שהאגף ביקש",
      dueOn: addDays(today, COMPLETION_REMINDER_DAYS),
      priority: "high",
    });
  }
  if (to === "rejected") {
    fx.push({
      type: "create_task",
      systemKey: key("appeal"),
      titleHe: "להחליט אם לקבל את ההחלטה, להשיג או לערער",
      dueOn: addDays(today, APPEAL_DEADLINE_DAYS),
      priority: "high",
    });
  }
  if (to === "partially_paid") {
    fx.push({
      type: "create_task",
      systemKey: key("balance"),
      titleHe: "לברר את היתרה בבקשה ששולמה חלקית",
      dueOn: addDays(today, BALANCE_FOLLOWUP_DAYS),
      priority: "normal",
    });
  }
  if (to === "paid" || to === "closed") {
    fx.push({ type: "resolve_tasks", systemKeyPrefix: key("balance") });
    fx.push({ type: "resolve_tasks", systemKeyPrefix: key("completion") });
  }
  if (to === "approved" || to === "in_review") fx.push({ type: "resolve_tasks", systemKeyPrefix: key("completion") });
  if (to === "appealed") fx.push({ type: "resolve_tasks", systemKeyPrefix: key("appeal") });
  return fx;
}

export type AllocationState = {
  currentStatus: ClaimStatus;
  allocatedAgorot: number;
  /** null = unknown */
  expectedAgorot: number | null;
  requestedAgorot: number;
};

export type DerivedStatus = { status: ClaimStatus; reasonHe: string } | null;

/**
 * Status implied by the money allocated to a claim. Returns null when nothing should change
 * (claim not in a payable status, or already correct).
 * paid = allocated >= expected; partially_paid = 0 < allocated < expected.
 * With an unknown expected amount any payment makes it partially_paid (the user closes it with a gap reason).
 */
export function deriveStatusFromAllocations(s: AllocationState): DerivedStatus {
  if (!PAYABLE_STATUSES.includes(s.currentStatus)) return null;
  let next: ClaimStatus;
  let reasonHe: string;
  if (s.allocatedAgorot <= 0) {
    if (s.currentStatus !== "paid" && s.currentStatus !== "partially_paid") return null;
    next = "submitted";
    reasonHe = "התשלומים ששויכו לבקשה הוסרו, והבקשה חזרה להמתנה.";
  } else if (s.expectedAgorot !== null && s.allocatedAgorot >= s.expectedAgorot) {
    next = "paid";
    reasonHe = "התקבל הסכום הצפוי.";
  } else {
    next = "partially_paid";
    reasonHe =
      s.expectedAgorot === null
        ? "התקבל תשלום, והחזר צפוי עדיין לא ידוע. אפשר לסגור את הבקשה כשברור שהתשלום מלא."
        : "התקבל פחות מהצפוי.";
  }
  return next === s.currentStatus ? null : { status: next, reasonHe };
}

/** The "45 days without payment" rule of chapter 7. */
export function isUnpaidOverdue(status: ClaimStatus, submittedOn: IsoDate | null, receivedAgorot: number, today: IsoDate, days = UNPAID_DAYS): boolean {
  if (!submittedOn || receivedAgorot > 0) return false;
  if (!["submitted", "in_review", "approved"].includes(status)) return false;
  return addDays(submittedOn, days) <= today;
}
