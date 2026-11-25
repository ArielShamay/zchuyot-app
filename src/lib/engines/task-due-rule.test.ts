import { describe, expect, it } from "vitest";
import { EMPTY_STATE, notificationRules } from "./notification-rules";
import { momentForDay } from "./dates";

const at = (iso: string) => new Date(`${iso}T09:00:00+02:00`);

describe("13. task due reminder", () => {
  it("fires on the due day and after it (high when late), never before; one per task and date", () => {
    const tasks = [
      { id: "t1", title: "לדבר עם אלי", dueOn: "2026-11-25" },
      { id: "t2", title: "לשלוח מסמך", dueOn: "2026-11-20" },
      { id: "t3", title: "בעתיד", dueOn: "2026-12-01" },
      { id: "t4", title: "בלי תאריך", dueOn: null },
    ];
    const r = notificationRules(at("2026-11-25"), { ...EMPTY_STATE, tasks }).filter((c) => c.kind === "task_due");
    expect(r.map((c) => c.dedupeKey).sort()).toEqual(["task_due:t1:2026-11-25", "task_due:t2:2026-11-20"]);
    expect(r.find((c) => c.dedupeKey.includes("t2"))?.priority).toBe("high");
    expect(r.find((c) => c.dedupeKey.includes("t1"))?.titleHe).toContain("היום");
  });
});

describe("momentForDay", () => {
  it("keeps the real time for today and uses a placeholder hour for other days", () => {
    const now = new Date("2026-11-25T12:32:10.123Z");
    expect(momentForDay("2026-11-25", now)).toBe(now);
    expect(momentForDay(null, now)).toBe(now);
    expect(momentForDay("2026-11-20", now).getMinutes()).toBe(0);
  });
});
