import { describe, expect, it } from "vitest";
import {
  canTransition,
  claimTaskIdentity,
  CLAIM_STATUS_LABEL_HE,
  deriveStatusFromAllocations,
  isUnpaidOverdue,
  PAYABLE_STATUSES,
  TRANSITIONS,
  transitionEffects,
} from "./claim-state-machine";
import type { ClaimStatus } from "./types";

const ctx = (over = {}) => ({ expenseCount: 2, allocatedAgorot: 0, expectedAgorot: 1000, requestedAgorot: 1200, ...over });

describe("transition table", () => {
  it("has a label for every status and no self loops", () => {
    for (const s of Object.keys(TRANSITIONS) as ClaimStatus[]) {
      expect(CLAIM_STATUS_LABEL_HE[s]).toBeTruthy();
      expect(TRANSITIONS[s]).not.toContain(s);
    }
  });
});

describe("canTransition", () => {
  it("rejects same status and disallowed jumps with Hebrew reasons", () => {
    expect(canTransition("draft", "draft", ctx())).toMatchObject({ ok: false });
    const r = canTransition("draft", "paid", ctx());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasonHe).toContain("טיוטה");
  });
  it("needs at least one expense to become ready/submitted", () => {
    expect(canTransition("draft", "ready", ctx({ expenseCount: 0 })).ok).toBe(false);
    expect(canTransition("draft", "submitted", ctx({ expenseCount: 0 })).ok).toBe(false);
    expect(canTransition("draft", "ready", ctx()).ok).toBe(true);
    expect(canTransition("ready", "submitted", ctx()).ok).toBe(true);
  });
  it("rejection requires a note", () => {
    expect(canTransition("in_review", "rejected", ctx()).ok).toBe(false);
    expect(canTransition("in_review", "rejected", ctx({ note: "  " })).ok).toBe(false);
    expect(canTransition("in_review", "rejected", ctx({ note: "חסר מסמך" })).ok).toBe(true);
  });
  it("paid / partially_paid require an allocation", () => {
    expect(canTransition("approved", "paid", ctx()).ok).toBe(false);
    expect(canTransition("approved", "partially_paid", ctx()).ok).toBe(false);
    expect(canTransition("approved", "paid", ctx({ allocatedAgorot: 1000 })).ok).toBe(true);
  });
  it("closing with a gap needs a gap reason", () => {
    expect(canTransition("partially_paid", "closed", ctx({ allocatedAgorot: 500 })).ok).toBe(false);
    expect(canTransition("partially_paid", "closed", ctx({ allocatedAgorot: 500, gapReason: "rate_cap" })).ok).toBe(true);
    expect(canTransition("paid", "closed", ctx({ allocatedAgorot: 1000 })).ok).toBe(true);
    // unknown expected falls back to requested
    expect(canTransition("partially_paid", "closed", ctx({ allocatedAgorot: 500, expectedAgorot: null })).ok).toBe(false);
    // neither expected nor requested: nothing to explain
    expect(canTransition("draft", "closed", { expenseCount: 0 }).ok).toBe(true);
  });
  it("closed can be reopened to in_review only", () => {
    expect(canTransition("closed", "in_review", ctx()).ok).toBe(true);
    expect(canTransition("closed", "paid", ctx({ allocatedAgorot: 5 })).ok).toBe(false);
  });
});

describe("transitionEffects", () => {
  const today = "2026-11-18";
  it("submitted: sets submitted_at once, marks expenses, starts the 45 day timer", () => {
    const fx = transitionEffects("c1", "draft", "submitted", today);
    expect(fx).toContainEqual({ type: "set_submitted_at" });
    expect(fx).toContainEqual({ type: "mark_expenses", status: "in_claim" });
    expect(fx).toContainEqual({ type: "start_timer", timer: "unpaid_45d", dueOn: "2027-01-02" });
    const resub = transitionEffects("c1", "needs_completion", "submitted", today);
    expect(resub).not.toContainEqual({ type: "set_submitted_at" });
    expect(transitionEffects("c1", "rejected", "submitted", today)).toContainEqual({ type: "set_submitted_at" });
  });
  it("needs_completion creates a task due in 3 days", () => {
    const fx = transitionEffects("c1", "in_review", "needs_completion", today);
    expect(fx).toContainEqual(expect.objectContaining({ type: "create_task", dueOn: "2026-11-21", priority: "high" }));
  });
  it("task keys carry no date, so a claim has one task per reason", () => {
    const keys = [
      transitionEffects("c1", "in_review", "needs_completion", today),
      transitionEffects("c1", "in_review", "rejected", today),
      transitionEffects("c1", "approved", "partially_paid", today),
    ]
      .flat()
      .flatMap((f) => (f.type === "create_task" ? [f.systemKey] : []));
    expect(keys).toEqual(["claim:c1:completion", "claim:c1:appeal", "claim:c1:balance"]);
  });
  it("claimTaskIdentity maps current and legacy keys to one (claim, reason)", () => {
    expect(claimTaskIdentity("claim:c1:balance")).toEqual({ claimId: "c1", reason: "balance" });
    expect(claimTaskIdentity("claim:c1:balance:2026-11-18")).toEqual({ claimId: "c1", reason: "balance" });
    expect(claimTaskIdentity("notif:claim_balance_30d:c1:2026-10-18")).toEqual({ claimId: "c1", reason: "balance" });
    expect(claimTaskIdentity("notif:claim_unpaid_45d:c1")).toEqual({ claimId: "c1", reason: "unpaid" });
    expect(claimTaskIdentity("notif:completion_untouched:c1:2026-06-10")).toEqual({ claimId: "c1", reason: "completion" });
    expect(claimTaskIdentity("notif:approval_expiring:a1:30")).toBeNull();
    expect(claimTaskIdentity(null)).toBeNull();
  });
  it("rejected creates an appeal task due in 30 days", () => {
    const fx = transitionEffects("c1", "in_review", "rejected", today);
    expect(fx).toContainEqual(expect.objectContaining({ type: "create_task", dueOn: "2026-12-18" }));
  });
  it("partially_paid creates a 30 day follow-up", () => {
    const fx = transitionEffects("c1", "approved", "partially_paid", today);
    expect(fx).toContainEqual(expect.objectContaining({ type: "create_task", dueOn: "2026-12-18", priority: "normal" }));
  });
  it("paid / closed resolve open system tasks", () => {
    for (const to of ["paid", "closed"] as const) {
      const fx = transitionEffects("c1", "approved", to, today);
      expect(fx).toContainEqual({ type: "resolve_tasks", systemKeyPrefix: "claim:c1:balance" });
    }
  });
  it("ready/draft return expenses to the pending basket; approved/in_review/appealed resolve tasks", () => {
    expect(transitionEffects("c1", "draft", "ready", today)).toContainEqual({ type: "mark_expenses", status: "pending_submission" });
    expect(transitionEffects("c1", "ready", "draft", today)).toContainEqual({ type: "mark_expenses", status: "pending_submission" });
    expect(transitionEffects("c1", "submitted", "approved", today)).toContainEqual({ type: "resolve_tasks", systemKeyPrefix: "claim:c1:completion" });
    expect(transitionEffects("c1", "submitted", "in_review", today)).toContainEqual({ type: "resolve_tasks", systemKeyPrefix: "claim:c1:completion" });
    expect(transitionEffects("c1", "rejected", "appealed", today)).toContainEqual({ type: "resolve_tasks", systemKeyPrefix: "claim:c1:appeal" });
  });
});

describe("deriveStatusFromAllocations", () => {
  const base = { currentStatus: "approved" as ClaimStatus, allocatedAgorot: 0, expectedAgorot: 1000 as number | null, requestedAgorot: 1200 };
  it("paid when allocated >= expected", () => {
    expect(deriveStatusFromAllocations({ ...base, allocatedAgorot: 1000 })?.status).toBe("paid");
    expect(deriveStatusFromAllocations({ ...base, allocatedAgorot: 1500 })?.status).toBe("paid");
  });
  it("partially_paid when 0 < allocated < expected", () => {
    const r = deriveStatusFromAllocations({ ...base, allocatedAgorot: 400 });
    expect(r?.status).toBe("partially_paid");
    expect(r?.reasonHe).toContain("פחות");
  });
  it("unknown expected -> partially_paid with a hint", () => {
    const r = deriveStatusFromAllocations({ ...base, expectedAgorot: null, allocatedAgorot: 400 });
    expect(r?.status).toBe("partially_paid");
    expect(r?.reasonHe).toContain("לא ידוע");
  });
  it("returns null when nothing changes or status is not payable", () => {
    expect(deriveStatusFromAllocations({ ...base, currentStatus: "paid", allocatedAgorot: 1000 })).toBeNull();
    expect(deriveStatusFromAllocations({ ...base, currentStatus: "closed", allocatedAgorot: 1000 })).toBeNull();
    expect(deriveStatusFromAllocations({ ...base, currentStatus: "draft", allocatedAgorot: 1000 })).toBeNull();
    expect(deriveStatusFromAllocations({ ...base, currentStatus: "rejected", allocatedAgorot: 1000 })).toBeNull();
    expect(deriveStatusFromAllocations({ ...base, allocatedAgorot: 0 })).toBeNull();
  });
  it("reverts to submitted when payments are removed", () => {
    expect(deriveStatusFromAllocations({ ...base, currentStatus: "paid" })?.status).toBe("submitted");
    expect(deriveStatusFromAllocations({ ...base, currentStatus: "partially_paid" })?.status).toBe("submitted");
  });
  it("every payable status can be derived", () => {
    for (const s of PAYABLE_STATUSES) expect(() => deriveStatusFromAllocations({ ...base, currentStatus: s, allocatedAgorot: 1 })).not.toThrow();
  });
});

describe("isUnpaidOverdue", () => {
  it("45 days after submission without money", () => {
    expect(isUnpaidOverdue("submitted", "2026-10-04", 0, "2026-11-18")).toBe(true);
    expect(isUnpaidOverdue("submitted", "2026-10-05", 0, "2026-11-18")).toBe(false);
    expect(isUnpaidOverdue("submitted", "2026-01-01", 5, "2026-11-18")).toBe(false);
    expect(isUnpaidOverdue("submitted", null, 0, "2026-11-18")).toBe(false);
    expect(isUnpaidOverdue("paid", "2026-01-01", 0, "2026-11-18")).toBe(false);
  });
});
