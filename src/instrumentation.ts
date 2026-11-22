/**
 * Runs once per server instance. Starts the in-process scheduler (Node runtime only; guarded against double start).
 * Never on Vercel: serverless instances are short-lived, so Vercel Cron calls /api/cron/* instead (see vercel.json).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VERCEL) return;
  const { startScheduler } = await import("@/server/jobs");
  startScheduler();
}
