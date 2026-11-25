import { addDays, addMonths, dayOfMonth, daysBetween, isIsoDate, monthKey, nextOccurrence, todayIso, yearOf, type IsoDate } from "./dates";
import { selectRates } from "./expected-refund";
import { formatAgorot, formatIsoDateDots, formatIsoDateHe, formatShortDateHe, plural } from "./format";
import { claimTaskKey, UNPAID_DAYS } from "./claim-state-machine";
import type { CatalogEntitlement, ClaimStatus, FamilyMemberInput } from "./types";

export type NotificationKind =
  | "monthly_submission"
  | "missing_recurring_receipt"
  | "claim_unpaid_45d"
  | "claim_balance_30d"
  | "completion_untouched"
  | "approval_expiring"
  | "quota_low"
  | "cap_80"
  | "wallet_unused"
  | "grant_missing"
  | "event_deadline"
  | "entitlement_deadline"
  | "rate_update"
  | "task_due";

export type NotificationCandidate = {
  kind: NotificationKind;
  /** stable per occurrence, so running the rules every day never duplicates a notification */
  dedupeKey: string;
  titleHe: string;
  bodyHe: string;
  link: string;
  dueOn: IsoDate | null;
  priority: "normal" | "high";
  /** set when the candidate is about one claim: the task/notification then carries the claim link */
  claimId?: string;
  /** set when the candidate is about one provider (e.g. an approval expiring): the task links to the provider page */
  providerId?: string;
  /**
   * Idempotency key of the automatic TASK for this candidate when it must be shared with another mechanism
   * (claim transitions create tasks for the same claim + reason). Defaults to `notif:<dedupeKey>`.
   */
  taskKey?: string;
};

export type NotificationRulesState = {
  /** day of month chosen by the user (default 23) */
  submissionDay: number;
  providers: { id: string; name: string; isActive: boolean; expenseMonths: string[] }[];
  pendingBaskets: { providerId: string; providerName: string; month: string; expenseCount: number; expectedAgorot: number | null }[];
  claims: {
    id: string;
    labelHe: string;
    status: ClaimStatus;
    submittedOn: IsoDate | null;
    statusChangedOn: IsoDate;
    receivedAgorot: number;
    lastPaymentOn: IsoDate | null;
    providerPhone?: string | null;
    modReferenceNumber?: string | null;
  }[];
  approvals: { id: string; providerId?: string | null; labelHe: string; validUntil: IsoDate | null; quotaUnits: number | null; usedUnits: number; status: string }[];
  caps: { key: string; labelHe: string; capAgorot: number; usedAgorot: number; year: number }[];
  wallets: { entitlementCode: string; nameHe: string; balanceAgorot: number | null; year: number }[];
  missingGrants: { entitlementCode: string; nameHe: string; month: string; payslipCode: string | null }[];
  family: FamilyMemberInput[];
  /** entitlements relevant to the household (caller removes not_eligible ones) */
  entitlements: CatalogEntitlement[];
  recentRateChanges: { entitlementCode: string; nameHe: string; validFrom: IsoDate }[];
  /** open tasks with a due date (the reminder fires on the day, once per due date) */
  tasks?: { id: string; title: string; dueOn: IsoDate | null }[];
};

export const EMPTY_STATE: NotificationRulesState = {
  submissionDay: 23,
  providers: [],
  pendingBaskets: [],
  claims: [],
  approvals: [],
  caps: [],
  wallets: [],
  missingGrants: [],
  family: [],
  entitlements: [],
  recentRateChanges: [],
  tasks: [],
};

export const MISSING_RECEIPT_FROM_DAY = 20;
export const COMPLETION_UNTOUCHED_DAYS = 3;
export const BALANCE_DAYS = 30;
export const CAP_WARN_BP = 8000;
export const EVENT_LOOKAHEAD_DAYS = 30;
export const RATE_CHANGE_RECENT_DAYS = 14;

function prevMonths(month: string, n: number): string[] {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) out.push(monthKey(addMonths(`${month}-01`, -i)));
  return out;
}

function uniqueRateAmount(e: CatalogEntitlement, date: IsoDate): number | null {
  const rates = selectRates(e.rates ?? [], date).filter((r) => r.amountAgorot !== null && (r.unit === "one_time" || r.unit === "per_year"));
  const set = new Set(rates.map((r) => r.amountAgorot));
  return set.size === 1 ? (rates[0].amountAgorot as number) : null;
}

/** Calm Hebrew, no exclamation marks, every item links straight to the screen where the user acts. */
export function notificationRules(now: Date, state: NotificationRulesState, tz?: string): NotificationCandidate[] {
  const today = todayIso(now, tz);
  const month = monthKey(today);
  const year = yearOf(today);
  const out: NotificationCandidate[] = [];
  const push = (c: NotificationCandidate) => out.push(c);

  // 1. monthly submission day
  if (state.pendingBaskets.length > 0 && dayOfMonth(today) >= state.submissionDay) {
    const providers = new Set(state.pendingBaskets.map((b) => b.providerId)).size;
    const allKnown = state.pendingBaskets.every((b) => b.expectedAgorot !== null);
    const total = state.pendingBaskets.reduce((s, b) => s + (b.expectedAgorot ?? 0), 0);
    push({
      kind: "monthly_submission",
      dedupeKey: `monthly_submission:${month}`,
      titleHe: "סלי ההגשה של החודש מוכנים",
      bodyHe: `סלי ההגשה של החודש מוכנים: ${providers} ${plural(providers, "ספק", "ספקים")}${allKnown ? `, צפוי ${formatAgorot(total)}` : ""}. 5 דקות וזה מאחוריך.`,
      link: "/submissions",
      dueOn: today,
      priority: "normal",
    });
  }

  // 2. missing receipt from a recurring provider
  if (dayOfMonth(today) >= MISSING_RECEIPT_FROM_DAY) {
    const prev = prevMonths(month, 3);
    for (const p of state.providers) {
      if (!p.isActive || p.expenseMonths.includes(month)) continue;
      const seen = prev.filter((m) => p.expenseMonths.includes(m)).length;
      if (seen >= 2) {
        push({
          kind: "missing_recurring_receipt",
          dedupeKey: `missing_receipt:${p.id}:${month}`,
          titleHe: "קבלה צפויה חסרה",
          bodyHe: `לא ראיתי החודש קבלה מ${p.name}. לבקש ממנו?`,
          link: `/providers/${p.id}`,
          dueOn: null,
          priority: "normal",
        });
      }
    }
  }

  // 3. 45 days without payment, and the 30 day balance reminder
  for (const c of state.claims) {
    if (c.status !== "partially_paid" && c.submittedOn && c.receivedAgorot === 0 && ["submitted", "in_review", "approved"].includes(c.status)) {
      const since = daysBetween(c.submittedOn, today);
      if (since >= UNPAID_DAYS) {
        const details = c.modReferenceNumber ? ` מספר הפנייה: ${c.modReferenceNumber}.` : "";
        push({
          kind: "claim_unpaid_45d",
          dedupeKey: `claim_unpaid_45d:${c.id}`,
          titleHe: "בקשה שעדיין לא שולמה",
          bodyHe: `בקשת ${c.labelHe} הוגשה ב־${formatIsoDateDots(c.submittedOn)}. רוצה את פרטי הפנייה לשיחה עם המוקד?${details}`,
          link: `/claims/${c.id}`,
          dueOn: addDays(c.submittedOn, UNPAID_DAYS),
          priority: "high",
          claimId: c.id,
          taskKey: claimTaskKey(c.id, "unpaid"),
        });
      }
    }
    if (c.status === "partially_paid" && c.lastPaymentOn && daysBetween(c.lastPaymentOn, today) >= BALANCE_DAYS) {
      push({
        kind: "claim_balance_30d",
        dedupeKey: `claim_balance_30d:${c.id}:${c.lastPaymentOn}`,
        titleHe: "יתרה בבקשה ששולמה חלקית",
        bodyHe: `בקשת ${c.labelHe} שולמה חלקית, התשלום האחרון ב־${formatIsoDateDots(c.lastPaymentOn)}. לברר את היתרה?`,
        link: `/claims/${c.id}`,
        dueOn: addDays(c.lastPaymentOn, BALANCE_DAYS),
        priority: "normal",
        claimId: c.id,
        taskKey: claimTaskKey(c.id, "balance"),
      });
    }
    // 4. needs_completion untouched for 3 days
    if (c.status === "needs_completion" && daysBetween(c.statusChangedOn, today) >= COMPLETION_UNTOUCHED_DAYS) {
      push({
        kind: "completion_untouched",
        dedupeKey: `completion_untouched:${c.id}:${c.statusChangedOn}`,
        titleHe: "נשארה השלמה לבקשה",
        bodyHe: `נשארה השלמה אחת לבקשת ${c.labelHe}.`,
        link: `/claims/${c.id}`,
        dueOn: addDays(c.statusChangedOn, COMPLETION_UNTOUCHED_DAYS),
        priority: "high",
        claimId: c.id,
        taskKey: claimTaskKey(c.id, "completion"),
      });
    }
  }

  // 5 + 6. approvals expiring (30 and 7 days) and quota nearly used
  for (const a of state.approvals) {
    if (a.status !== "active") continue;
    if (a.validUntil) {
      const left = daysBetween(today, a.validUntil);
      if (left >= 0 && left <= 30) {
        const stage = left <= 7 ? 7 : 30;
        push({
          kind: "approval_expiring",
          dedupeKey: `approval_expiring:${a.id}:${stage}`,
          titleHe: "אישור עומד לפוג",
          bodyHe: `האישור ל${a.labelHe} בתוקף עד ${formatShortDateHe(a.validUntil)}. כדאי לבקש חידוש עכשיו.`,
          link: a.providerId ? `/providers/${a.providerId}` : "/providers",
          dueOn: a.validUntil,
          priority: stage === 7 ? "high" : "normal",
          ...(a.providerId ? { providerId: a.providerId } : {}),
        });
      }
    }
    if (a.quotaUnits !== null) {
      const remaining = a.quotaUnits - a.usedUnits;
      if (remaining >= 1 && remaining <= 2) {
        push({
          kind: "quota_low",
          dedupeKey: `quota_low:${a.id}:${remaining}`,
          titleHe: "מכסת המפגשים מתקרבת",
          bodyHe: remaining === 1 ? `נשאר מפגש אחד מאושר ב${a.labelHe}.` : `נשארו ${remaining} מפגשים מאושרים ב${a.labelHe}.`,
          link: "/providers",
          dueOn: null,
          priority: "normal",
        });
      }
    }
  }

  // 7. annual cap at 80%
  for (const c of state.caps) {
    if (c.capAgorot > 0 && (c.usedAgorot * 10_000) / c.capAgorot >= CAP_WARN_BP) {
      const pct = Math.min(100, Math.floor((c.usedAgorot * 100) / c.capAgorot));
      push({
        kind: "cap_80",
        dedupeKey: `cap_80:${c.key}:${c.year}`,
        titleHe: "התקרה השנתית מתקרבת",
        bodyHe:
          c.usedAgorot >= c.capAgorot
            ? `נוצלה כל התקרה השנתית של ${c.labelHe}.`
            : `נוצלו ${pct}% מתקרת ${c.labelHe} השנה.`,
        link: "/money",
        dueOn: null,
        priority: "normal",
      });
    }
  }

  // 8. unused annual wallet (October and November)
  const m = Number(today.slice(5, 7));
  if (m === 10 || m === 11) {
    for (const w of state.wallets) {
      if (w.year === year && w.balanceAgorot !== null && w.balanceAgorot > 0) {
        push({
          kind: "wallet_unused",
          dedupeKey: `wallet_unused:${w.entitlementCode}:${month}`,
          titleHe: "ארנק שנתי שלא נוצל",
          bodyHe: `נשארו ${formatAgorot(w.balanceAgorot)} ב${w.nameHe} לשנה זו. היתרה לא עוברת לשנה הבאה.`,
          link: "/rights",
          dueOn: `${year}-12-31`,
          priority: "normal",
        });
      }
    }
  }

  // 9. automatic grant did not show up after the payslip of its month
  for (const g of state.missingGrants) {
    push({
      kind: "grant_missing",
      dedupeKey: `grant_missing:${g.entitlementCode}:${g.month}`,
      titleHe: "מענק אוטומטי שלא זוהה בתלוש",
      bodyHe: `${g.nameHe} מגיע בדרך כלל בחודש ${Number(g.month.slice(5, 7))} ולא מופיע בתלוש${g.payslipCode ? ` (קוד ${g.payslipCode})` : ""}. לבדוק?`,
      link: "/money/grants",
      dueOn: null,
      priority: "normal",
    });
  }

  // 10. event deadlines (e.g. bar/bat mitzva) from children's birth dates
  for (const e of state.entitlements) {
    if (e.paymentModel !== "event_grant") continue;
    const age = e.eligibilityRules?.child_age_min;
    if (age == null) continue;
    const kids = state.family.filter((f) => f.relation === "child" && f.isActive !== false && f.birthDate);
    for (const kid of kids) {
      const eventOn = addMonths(kid.birthDate as IsoDate, age * 12);
      const toEvent = daysBetween(today, eventOn);
      const amount = uniqueRateAmount(e, eventOn);
      const amountText = amount !== null ? ` מגיע מענק ${formatAgorot(amount)}.` : "";
      if (toEvent >= 0 && toEvent <= EVENT_LOOKAHEAD_DAYS) {
        push({
          kind: "event_deadline",
          dedupeKey: `event:${e.code}:${kid.id}:soon`,
          titleHe: "אירוע משפחתי מתקרב",
          bodyHe: `${e.nameHe} של ${kid.name} ${toEvent === 0 ? "היום" : `ב־${formatIsoDateDots(eventOn)}`}.${amountText} הנה מה לעשות.`,
          link: `/rights`,
          dueOn: eventOn,
          priority: "normal",
        });
      }
      const rule = e.deadlineRule;
      if (rule?.type === "months_after_event" && typeof rule.value === "number" && toEvent <= 0) {
        const deadline = addMonths(eventOn, rule.value);
        const left = daysBetween(today, deadline);
        if (left >= 0 && left <= 30) {
          const stage = left <= 7 ? 7 : 30;
          push({
            kind: "event_deadline",
            dedupeKey: `event:${e.code}:${kid.id}:deadline${stage}`,
            titleHe: "המועד להגשה מתקרב",
            bodyHe: `אפשר להגיש בקשה ל${e.nameHe} של ${kid.name} עד ${formatIsoDateHe(deadline)}.`,
            link: "/rights",
            dueOn: deadline,
            priority: stage === 7 ? "high" : "normal",
          });
        }
      }
    }
  }

  // 11. fixed-date entitlement deadlines (30 and 7 days)
  for (const e of state.entitlements) {
    const rule = e.deadlineRule;
    if (!rule) continue;
    let target: string | null = null;
    if (rule.type === "fixed_date" && typeof rule.value === "string") target = rule.value;
    else if (rule.type === "date_range" && rule.value && typeof rule.value === "object") target = (rule.value as { to?: string }).to ?? null;
    if (!target) continue;
    const deadline = resolveDeadline(target, today);
    if (!deadline) continue;
    const left = daysBetween(today, deadline);
    if (left >= 0 && left <= 30) {
      const stage = left <= 7 ? 7 : 30;
      push({
        kind: "entitlement_deadline",
        dedupeKey: `entitlement_deadline:${e.code}:${deadline}:${stage}`,
        titleHe: "מועד אחרון מתקרב",
        bodyHe: `המועד להגשה עבור ${e.nameHe} הוא ${formatIsoDateHe(deadline)}.`,
        link: "/rights",
        dueOn: deadline,
        priority: stage === 7 ? "high" : "normal",
      });
    }
  }

  // 12. yearly rate update notice (January, or right after the content manager changed a rate)
  if (m === 1 && dayOfMonth(today) <= 15) {
    push({
      kind: "rate_update",
      dedupeKey: `rate_update:${year}`,
      titleHe: `עדכון תעריפים לשנת ${year}`,
      bodyHe: `התעריפים לשנת ${year} מתעדכנים בתחילת השנה. כדאי להציץ בהחזר הצפוי של הספקים הקבועים.`,
      link: "/rights",
      dueOn: null,
      priority: "normal",
    });
  }
  for (const r of state.recentRateChanges) {
    const age = daysBetween(r.validFrom, today);
    if (age >= 0 && age <= RATE_CHANGE_RECENT_DAYS) {
      push({
        kind: "rate_update",
        dedupeKey: `rate_update:${r.entitlementCode}:${r.validFrom}`,
        titleHe: "תעריף עודכן",
        bodyHe: `התעריף של ${r.nameHe} עודכן. ההחזר הצפוי חושב מחדש.`,
        link: "/rights",
        dueOn: null,
        priority: "normal",
      });
    }
  }

  // 13. a task's due date has arrived (one reminder per task and due date; moving the date gives a new reminder)
  for (const t of state.tasks ?? []) {
    if (!t.dueOn || t.dueOn > today) continue;
    const late = t.dueOn < today;
    push({
      kind: "task_due",
      dedupeKey: `task_due:${t.id}:${t.dueOn}`,
      titleHe: late ? `משימה שעבר המועד שלה: ${t.title}` : `היום: ${t.title}`,
      bodyHe: late ? `המועד היה ${formatIsoDateDots(t.dueOn)}. אפשר לבצע, לדחות או לסמן שבוצעה.` : "תזכורת למשימה שקבעת להיום.",
      link: "/tasks",
      dueOn: t.dueOn,
      priority: late ? "high" : "normal",
    });
  }

  return out;
}

/** 'YYYY-MM-DD' stays as is; 'MM-DD' means the next occurrence on or after today. */
export function resolveDeadline(value: string, today: IsoDate): IsoDate | null {
  if (isIsoDate(value)) return value;
  const m = /^(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return nextOccurrence(today, month, day);
}
