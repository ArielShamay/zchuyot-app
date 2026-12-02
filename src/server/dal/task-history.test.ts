import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TenantContext } from "@/lib/tenant";
import { makeHousehold, setupTestDb, type TestDb } from "@/test/db";
import { addTaskNote, completeTask, createTask, listTaskEvents, reopenTask, snoozeTask, updateTask } from "./index";

let t: TestDb;
let ctx: TenantContext;
let other: TenantContext;

beforeAll(async () => {
  t = await setupTestDb();
  ctx = await makeHousehold(t.db);
  other = await makeHousehold(t.db);
}, 60_000);
afterAll(async () => {
  await t.close();
});

describe("task history", () => {
  it("records creation, edits (only what changed), status changes and notes, newest first", async () => {
    const task = await createTask(ctx, { title: "לשבת עם אודי", dueOn: "2026-12-02", priority: "high", status: "open" });
    await updateTask(ctx, task.id, { title: "לשבת עם אודי", dueOn: "2026-12-21" });
    await addTaskNote(ctx, task.id, "אודי אמר שיטפל בזה כשהוא חוזר בעוד 19 יום");
    await snoozeTask(ctx, task.id, "2026-12-21");
    await reopenTask(ctx, task.id);
    await completeTask(ctx, task.id);
    await updateTask(ctx, task.id, { title: "לשבת עם אודי" }); // no change -> no entry

    const events = await listTaskEvents(ctx, task.id);
    expect(events.map((e) => e.kind)).toEqual(["status", "status", "status", "note", "edited", "created"]);
    const edit = events.find((e) => e.kind === "edited")!;
    expect(edit.changes).toEqual({ dueOn: ["2026-12-02", "2026-12-21"] });
    expect(events.find((e) => e.kind === "note")?.note).toContain("19 יום");
    expect(events[0].changes?.status).toEqual(["open", "done"]);
  });

  it("is household scoped", async () => {
    const task = await createTask(ctx, { title: "פרטי", status: "open", priority: "normal" });
    await expect(addTaskNote(other, task.id, "x")).rejects.toThrow();
    expect(await listTaskEvents(other, task.id)).toEqual([]);
  });
});
