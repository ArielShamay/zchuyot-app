import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env as appEnv } from "@/env";

/**
 * Shared secret for POST /api/cron/*. Read from `env.CRON_SECRET` (src/env.ts) (min 24 chars). When it is not configured the
 * endpoints answer 503, so a missing secret can never open them up.
 */
const secretSchema = z.string().min(24);

export type CronAuth = { ok: true } | { ok: false; status: 401 | 503 };

export function checkCronAuth(headers: Pick<Headers, "get">, env: Record<string, string | undefined> = { CRON_SECRET: appEnv.CRON_SECRET }): CronAuth {
  const parsed = secretSchema.safeParse(env.CRON_SECRET);
  if (!parsed.success) return { ok: false, status: 503 };
  const bearer = headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const supplied = headers.get("x-cron-secret") ?? bearer ?? "";
  const a = Buffer.from(supplied);
  const b = Buffer.from(parsed.data);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, status: 401 };
  return { ok: true };
}
