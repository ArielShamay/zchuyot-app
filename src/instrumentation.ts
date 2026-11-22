/** Runs once per server instance. Starts the in-process scheduler (Node runtime only; guarded against double start). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startScheduler } = await import("@/server/jobs");
  startScheduler();
}
