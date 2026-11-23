import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { setupTestDb, type TestDb } from "@/test/db";
import { REGISTRATION_CLOSED } from "./demo";

/** Real Better Auth instance against a throwaway DB, with DEMO_MODE=true at import time. */
let t: TestDb;
let auth: typeof import("./auth").auth;
const saved = { DEMO_MODE: process.env.DEMO_MODE, BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET };

beforeAll(async () => {
  t = await setupTestDb();
  process.env.DEMO_MODE = "true";
  process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-123";
  vi.resetModules();
  ({ auth } = await import("./auth"));
}, 60_000);

afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await t.close();
});

describe("sign-up in demo mode", () => {
  it("is refused server-side and creates no user", async () => {
    await expect(auth.api.signUpEmail({ body: { email: "new@example.com", password: "Abcdef12", name: "חדש" } })).rejects.toMatchObject({
      body: expect.objectContaining({ message: REGISTRATION_CLOSED }),
    });
    expect(await t.db.select().from(schema.user).where(eq(schema.user.email, "new@example.com"))).toHaveLength(0);
  });
});
