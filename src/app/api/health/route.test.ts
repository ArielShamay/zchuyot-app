import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { setupTestDb, type TestDb } from "@/test/db";
import { GET } from "./route";

let t: TestDb;
beforeAll(async () => {
  t = await setupTestDb();
}, 60_000);
afterAll(async () => {
  await t.close();
});

describe("GET /api/health", () => {
  it("answers ok without auth and is not cacheable", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ status: "ok", db: "ok" });
  });

  it("answers 503 without leaking the error when the database fails", async () => {
    const spy = vi.spyOn(t.db, "execute").mockRejectedValueOnce(new Error("password=secret host=db.internal"));
    const res = await GET();
    spy.mockRestore();
    expect(res.status).toBe(503);
    const text = JSON.stringify(await res.json());
    expect(text).toBe('{"status":"error","db":"error"}');
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
