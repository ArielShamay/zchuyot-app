import { describe, expect, it } from "vitest";
import { checkCronAuth } from "./cron-auth";

const SECRET = "s".repeat(32);
const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });

describe("checkCronAuth", () => {
  it("is disabled (503) without a configured secret", () => {
    expect(checkCronAuth(h({ "x-cron-secret": SECRET }), {})).toEqual({ ok: false, status: 503 });
    expect(checkCronAuth(h({ "x-cron-secret": "short" }), { CRON_SECRET: "short" })).toEqual({ ok: false, status: 503 });
  });
  it("rejects missing or wrong secrets", () => {
    expect(checkCronAuth(h({}), { CRON_SECRET: SECRET })).toEqual({ ok: false, status: 401 });
    expect(checkCronAuth(h({ "x-cron-secret": "x".repeat(32) }), { CRON_SECRET: SECRET })).toEqual({ ok: false, status: 401 });
  });
  it("accepts the header or a bearer token", () => {
    expect(checkCronAuth(h({ "x-cron-secret": SECRET }), { CRON_SECRET: SECRET })).toEqual({ ok: true });
    expect(checkCronAuth(h({ authorization: `Bearer ${SECRET}` }), { CRON_SECRET: SECRET })).toEqual({ ok: true });
  });
  it("accepts only the Bearer scheme in Authorization (Vercel Cron format)", () => {
    expect(checkCronAuth(h({ authorization: SECRET }), { CRON_SECRET: SECRET })).toEqual({ ok: false, status: 401 });
    expect(checkCronAuth(h({ authorization: `Basic ${SECRET}` }), { CRON_SECRET: SECRET })).toEqual({ ok: false, status: 401 });
    expect(checkCronAuth(h({ authorization: `Bearer ${SECRET}x` }), { CRON_SECRET: SECRET })).toEqual({ ok: false, status: 401 });
  });
});
