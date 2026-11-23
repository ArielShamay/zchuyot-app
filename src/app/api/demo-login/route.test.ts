import { afterEach, describe, expect, it, vi } from "vitest";

const signInEmail = vi.fn(async () => ({}));
const ensureDemoUser = vi.fn(async () => ({ userId: "demo", householdId: "h", seeded: false }));
const consumeDemoLoginRate = vi.fn(async () => ({ allowed: true, retryAfter: 0 }));
let headerValues: Record<string, string> = {};

vi.mock("@/server/auth", () => ({ auth: { api: { signInEmail: (...a: unknown[]) => signInEmail(...(a as [])) } } }));
vi.mock("@/server/demo-user", () => ({
  ensureDemoUser: () => ensureDemoUser(),
  resetDemoPassword: vi.fn(async () => {}),
  consumeDemoLoginRate: () => consumeDemoLoginRate(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(headerValues) }));

const { POST } = await import("./route");

const ORIGINAL = process.env.DEMO_MODE;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = ORIGINAL;
  headerValues = {};
  vi.clearAllMocks();
});

describe("POST /api/demo-login", () => {
  it("is a 404 when DEMO_MODE is off, and touches nothing", async () => {
    delete process.env.DEMO_MODE;
    const res = await POST();
    expect(res.status).toBe(404);
    process.env.DEMO_MODE = "false";
    expect((await POST()).status).toBe(404);
    expect(ensureDemoUser).not.toHaveBeenCalled();
    expect(signInEmail).not.toHaveBeenCalled();
  });

  it("creates the account lazily and signs in through Better Auth when on", async () => {
    process.env.DEMO_MODE = "true";
    headerValues = { host: "zchuyot-app.vercel.app", origin: "https://zchuyot-app.vercel.app" };
    const res = await POST();
    expect(res.status).toBe(200);
    expect(ensureDemoUser).toHaveBeenCalledTimes(1);
    expect(signInEmail).toHaveBeenCalledTimes(1);
  });

  it("refuses cross-site posts and rate-limited callers", async () => {
    process.env.DEMO_MODE = "true";
    headerValues = { host: "zchuyot-app.vercel.app", origin: "https://evil.example" };
    expect((await POST()).status).toBe(403);
    headerValues = { host: "zchuyot-app.vercel.app" };
    consumeDemoLoginRate.mockResolvedValueOnce({ allowed: false, retryAfter: 30 });
    const res = await POST();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("30");
    expect(signInEmail).not.toHaveBeenCalled();
  });
});
