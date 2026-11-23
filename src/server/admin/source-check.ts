import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { conflict, invalid } from "@/server/dal/errors";
import { adminDataDir, appendAdminAudit } from "./audit";
import { assertEditorWrite, type PlatformActor } from "./guards";
import { sourcesDir } from "./sources";

/**
 * "Check sources" runner. POLICY: the official site's robots.txt disallows bots; the owner authorised ONLY the
 * closed-list mode below, on the two existing list files, 1 request / 3 s (enforced inside the crawler).
 * This module never edits the list files, never passes any other URL/flag, and runs the two lists strictly in sequence.
 */
export const CHECK_LISTS = ["targeted-urls.txt", "targeted-urls-supplement.txt"] as const;

/** The ONLY crawler invocation this app can make. */
export function buildCheckArgs(list: string): string[] {
  return ["src/crawl.mjs", "--targeted-list", list, "--override-robots-for-list", "--check"];
}

/** Shown when the check is requested on a serverless deployment (Vercel). */
export const SOURCE_CHECK_LOCAL_ONLY = "בדיקת המקורות זמינה רק בהרצה מקומית של המערכת.";

export const toolsDir = () => process.env.ZCHUYOT_SCRAPE_DIR ?? path.join(process.cwd(), "tools", "scrape");
const MAX_RUN_MS = 60 * 60 * 1000;

export type CheckState = "idle" | "running" | "done" | "failed";
export type CheckStatus = {
  state: CheckState;
  runId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  startedBy: string | null;
  pid: number | null;
  step: number;
  totalSteps: number;
  currentList: string | null;
  exitCodes: Record<string, number | null>;
  logFile: string | null;
  changedUrls: string[];
  enqueued: number;
  error: string | null;
  /** Parsed from the crawler's "[i/N]" log lines. */
  progress: { done: number; total: number } | null;
};

const idle = (): CheckStatus => ({
  state: "idle",
  runId: null,
  startedAt: null,
  finishedAt: null,
  startedBy: null,
  pid: null,
  step: 0,
  totalSteps: CHECK_LISTS.length,
  currentList: null,
  exitCodes: {},
  logFile: null,
  changedUrls: [],
  enqueued: 0,
  error: null,
  progress: null,
});

const statusFile = () => path.join(adminDataDir(), "source-check-status.json");
const lockFile = () => path.join(adminDataDir(), "source-check.lock");
const g = globalThis as { __zchuyotSourceCheckActive?: string };

function writeStatus(s: CheckStatus) {
  fs.mkdirSync(adminDataDir(), { recursive: true });
  fs.writeFileSync(statusFile(), JSON.stringify(s, null, 2), "utf8");
}
function readRaw(): CheckStatus {
  try {
    return { ...idle(), ...(JSON.parse(fs.readFileSync(statusFile(), "utf8")) as CheckStatus) };
  } catch {
    return idle();
  }
}
const pidAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const releaseLock = () => {
  try {
    fs.unlinkSync(lockFile());
  } catch {
    /* already gone */
  }
};

/** Detects a run that died with its server process (or hung) and frees the lock. */
function reapStale(s: CheckStatus): CheckStatus {
  if (s.state !== "running") return s;
  const tooOld = s.startedAt ? Date.now() - Date.parse(s.startedAt) > MAX_RUN_MS + 60_000 : true;
  const orphan = s.pid === process.pid ? g.__zchuyotSourceCheckActive !== s.runId : s.pid !== null && !pidAlive(s.pid);
  if (!tooOld && !orphan) return s;
  const next: CheckStatus = { ...s, state: "failed", finishedAt: new Date().toISOString(), error: "הבדיקה הופסקה באמצע (השרת הופעל מחדש). אפשר להריץ שוב." };
  writeStatus(next);
  releaseLock();
  return next;
}

export function readLogTail(logFile: string | null, lines = 60): string {
  if (!logFile) return "";
  const full = path.resolve(adminDataDir(), path.basename(logFile));
  try {
    const buf = fs.readFileSync(full, "utf8");
    return buf.split(/\r?\n/).slice(-lines).join("\n");
  } catch {
    return "";
  }
}

function progressOf(logFile: string | null): CheckStatus["progress"] {
  const tail = readLogTail(logFile, 400);
  let last: RegExpMatchArray | null = null;
  for (const m of tail.matchAll(/^\[(?:pdf )?(\d+)\/(\d+)\]/gm)) last = m;
  return last ? { done: Number(last[1]), total: Number(last[2]) } : null;
}

export function getSourceCheckStatus(): CheckStatus {
  const s = reapStale(readRaw());
  return s.state === "running" ? { ...s, progress: progressOf(s.logFile) } : s;
}

type ChangeEntry = { url: string; changed_at: string; previous_sha256?: string; new_sha256?: string };

function readChangesSince(startedAt: string): ChangeEntry[] {
  try {
    const all = JSON.parse(fs.readFileSync(path.join(sourcesDir(), "changes.json"), "utf8")) as ChangeEntry[];
    return all.filter((c) => c.url && c.changed_at >= startedAt);
  } catch {
    return [];
  }
}

/** Queues one open "changed" review item per changed page (deduplicated by url). Returns the number added. */
export async function enqueueChangedPages(changes: ChangeEntry[], runId: string): Promise<number> {
  let added = 0;
  const seen = new Set<string>();
  for (const c of changes) {
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    const Q = schema.catalogReviewQueue;
    const open = await db
      .select({ id: Q.id })
      .from(Q)
      .where(and(eq(Q.kind, "changed"), eq(Q.status, "open"), sql`${Q.details}->>'url' = ${c.url}`))
      .limit(1);
    if (open.length) continue;
    const [src] = await db.select({ id: schema.officialSources.id }).from(schema.officialSources).where(eq(schema.officialSources.url, c.url)).limit(1);
    await db.insert(Q).values({
      sourceId: src?.id ?? null,
      kind: "changed",
      details: { url: c.url, oldSha256: c.previous_sha256 ?? null, newSha256: c.new_sha256 ?? null, detectedBy: "source-check", runId },
    });
    added += 1;
  }
  return added;
}

export type RunnerOptions = { nodeExe?: string; lists?: readonly string[]; toolsDir?: string; argsFor?: (list: string) => string[] };

function runOne(opts: Required<Pick<RunnerOptions, "nodeExe" | "toolsDir" | "argsFor">>, list: string, log: fs.WriteStream): Promise<number | null> {
  return new Promise((resolve) => {
    log.write(`\n=== ${new Date().toISOString()} node ${opts.argsFor(list).join(" ")} (cwd tools/scrape) ===\n`);
    const child = spawn(opts.nodeExe, opts.argsFor(list), { cwd: opts.toolsDir, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    child.stdout.on("data", (d) => log.write(d));
    child.stderr.on("data", (d) => log.write(d));
    const timer = setTimeout(() => child.kill(), MAX_RUN_MS / CHECK_LISTS.length);
    child.on("error", (e) => {
      log.write(`spawn error: ${e.message}\n`);
      clearTimeout(timer);
      resolve(null);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

async function runSequence(initial: CheckStatus, opts: Required<Pick<RunnerOptions, "nodeExe" | "toolsDir" | "argsFor">>, lists: readonly string[]) {
  let s = initial;
  const log = fs.createWriteStream(path.join(adminDataDir(), s.logFile!), { flags: "a" });
  try {
    for (const [i, list] of lists.entries()) {
      s = { ...s, step: i + 1, currentList: list };
      writeStatus(s);
      const code = await runOne(opts, list, log);
      s = { ...s, exitCodes: { ...s.exitCodes, [list]: code } };
      writeStatus(s);
    }
    const changes = readChangesSince(s.startedAt!);
    const added = await enqueueChangedPages(changes, s.runId!);
    log.write(`\nchanged pages: ${changes.length}, review items added: ${added}\n`);
    const failed = Object.values(s.exitCodes).some((c) => c !== 0);
    s = { ...s, state: failed ? "failed" : "done", finishedAt: new Date().toISOString(), changedUrls: [...new Set(changes.map((c) => c.url))], enqueued: added, currentList: null, error: failed ? "אחת מרשימות הבדיקה הסתיימה בשגיאה. פרטים ביומן." : null };
  } catch (e) {
    s = { ...s, state: "failed", finishedAt: new Date().toISOString(), currentList: null, error: `הבדיקה נכשלה: ${(e as Error).message}` };
  } finally {
    writeStatus(s);
    try {
      await appendAdminAudit({ actorUserId: s.startedBy ?? "system", action: "sources.check.finish", entityType: "source_check", entityId: s.runId, after: { state: s.state, changed: s.changedUrls.length, enqueued: s.enqueued, exitCodes: s.exitCodes } });
    } catch {
      /* audit must never block the lock release */
    }
    log.end();
    releaseLock();
    g.__zchuyotSourceCheckActive = undefined;
  }
}

/**
 * Starts a check in the background and returns immediately (poll `getSourceCheckStatus`). One run at a time (lock file).
 * `await: true` (tests) resolves when the whole run has finished.
 */
export async function startSourceCheck(actor: PlatformActor, opts: RunnerOptions & { await?: boolean } = {}): Promise<CheckStatus> {
  assertEditorWrite(actor);
  // Serverless (Vercel): no child processes, no crawler files, no persistent disk for the status/lock/log files.
  if (process.env.VERCEL) throw invalid(SOURCE_CHECK_LOCAL_ONLY);
  reapStale(readRaw());
  const tools = opts.toolsDir ?? toolsDir();
  const lists = opts.lists ?? CHECK_LISTS;
  for (const l of lists) if (!fs.existsSync(path.join(/*turbopackIgnore: true*/ tools, l))) throw invalid(`קובץ הרשימה ${l} לא נמצא, ולכן אי אפשר להריץ בדיקה.`);
  fs.mkdirSync(adminDataDir(), { recursive: true });
  try {
    fs.writeFileSync(lockFile(), JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { flag: "wx" });
  } catch {
    throw conflict("בדיקה כבר רצה כרגע. אפשר לחכות שתסתיים.");
  }
  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const initial: CheckStatus = {
    ...idle(),
    state: "running",
    runId,
    startedAt: new Date().toISOString(),
    startedBy: actor.userId,
    pid: process.pid,
    totalSteps: lists.length,
    logFile: `source-check-${runId}.log`,
  };
  g.__zchuyotSourceCheckActive = runId;
  writeStatus(initial);
  await appendAdminAudit({ actorUserId: actor.userId, actorRole: actor.platformRole, action: "sources.check.start", entityType: "source_check", entityId: runId, after: { lists } });
  const run = runSequence(initial, { nodeExe: opts.nodeExe ?? process.execPath, toolsDir: tools, argsFor: opts.argsFor ?? buildCheckArgs }, lists);
  if (opts.await) await run;
  else void run.catch(() => undefined);
  return opts.await ? readRaw() : initial;
}
