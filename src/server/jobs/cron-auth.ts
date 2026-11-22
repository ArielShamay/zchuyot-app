import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env as appEnv } from "@/env";

/**
 * Shared secret for /api/cron/* (GET from Vercel Cron, POST from other schedulers). Read from `env.CRON_SECRET` (src/env.ts) (min 24 chars). When it is not configured the
 * endpoints answer 503, so a missing secret can never open them up.
 */
const secretSchema = z.string().min(24);

export type CronAuth = { ok: true } | { ok: false; status: 401 | 503 };

export function checkCronAuth(headers: Pick<Headers, "get">, env: Record<string, string | undefined> = { CRON_SECRET: appEnv.CRON_SECRET }): CronAuth {
  const parsed = secretSchema.safeParse(env.CRON_SECRET);
  if (!parsed.success) return { ok: false, status: 503 };
  const b = Buffer.from(parsed.data);
  const matches = (supplied: string | null | undefined) => {
    if (!supplied) return false;
    const a = Buffer.from(supplied);
    return a.length === b.length && timingSafeEqual(a, b);
  };
  // Vercel Cron sends exactly `Authorization: Bearer <CRON_SECRET>`; a bare secret in Authorization is not accepted.
  const bearer = /^Bearer (\S+)$/i.exec(headers.get("authorization")?.trim() ?? "")?.[1];
  const xSecret = headers.get("x-cron-secret");
  if (!matches(bearer) && !matches(xSecret)) return { ok: false, status: 401 };
  return { ok: true };
}
