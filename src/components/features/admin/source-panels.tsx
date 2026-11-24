"use client";

import { useAdminReadOnly } from "./read-only";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { notify } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSourceCheckStatusAction, resolveReviewAction, runCatalogImportAction, startSourceCheckAction } from "@/server/actions/admin";
import type { CheckStatus } from "@/server/admin/source-check";
import type { ImportReport } from "@/server/services/catalog-import";

const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" }) : "");

export function SourceCheckPanel({ initial }: { initial: CheckStatus }) {
  const router = useRouter();
  const [status, setStatus] = useState<CheckStatus>(initial);
  const [log, setLog] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const readOnly = useAdminReadOnly();
  const wasRunning = useRef(initial.state === "running");

  const poll = useCallback(async () => {
    const res = await getSourceCheckStatusAction();
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setStatus(res.data.status);
    setLog(res.data.log);
    if (wasRunning.current && res.data.status.state !== "running") {
      wasRunning.current = false;
      router.refresh();
    }
  }, [router]);

  useEffect(() => {
    if (status.state !== "running") return;
    wasRunning.current = true;
    const t = setInterval(() => void poll(), 3000);
    const first = setTimeout(() => void poll(), 800);
    return () => {
      clearInterval(t);
      clearTimeout(first);
    };
  }, [status.state, poll]);

  const running = status.state === "running";
  const pct = status.progress && status.progress.total ? Math.round((status.progress.done / status.progress.total) * 100) : null;

  return (
    <section aria-labelledby="check-h" className="mb-8 rounded-[12px] bg-card p-4 ring-1 ring-border">
      <h2 id="check-h" className="text-xl font-bold text-brand-ink md:text-2xl">
        בדיקת שינויים במקורות
      </h2>
      <p className="mb-3 text-base text-muted-foreground">
        טוענת מחדש רק את שתי רשימות הכתובות הסגורות באתר האגף, כתובת אחת כל 3 שניות. זה יכול לקחת כמה דקות.
      </p>
      <Button
        disabled={readOnly || running || pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await startSourceCheckAction();
            if (!res.ok) {
              setError(res.error);
              return;
            }
            setStatus(res.data);
            notify.info("הבדיקה התחילה.");
          })
        }
      >
        בדיקת שינויים במקורות
      </Button>
      {error ? (
        <p role="alert" className="mt-3 rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
          {error}
        </p>
      ) : null}
      <div role="status" aria-live="polite" className="mt-3 text-base" data-testid="check-status">
        {status.state === "idle" ? <p className="text-muted-foreground">עוד לא הורצה בדיקה.</p> : null}
        {running ? (
          <p>
            רצה רשימה {status.step} מתוך {status.totalSteps}
            {status.progress ? ` · ${status.progress.done} מתוך ${status.progress.total} כתובות${pct !== null ? ` (${pct}%)` : ""}` : ""}…
          </p>
        ) : null}
        {status.state === "done" ? (
          <p>
            הבדיקה הסתיימה ב-{fmtTime(status.finishedAt)}. {status.changedUrls.length === 0 ? "לא זוהו שינויים." : `זוהו ${status.changedUrls.length} דפים ששונו, ${status.enqueued} נוספו לתור הסקירה.`}
          </p>
        ) : null}
        {status.state === "failed" ? <p className="font-medium text-attention">{status.error ?? "הבדיקה נכשלה."}</p> : null}
      </div>
      {status.state === "done" && status.changedUrls.length > 0 ? (
        <ul className="mt-2 list-disc ps-6 text-sm">
          {status.changedUrls.map((u) => (
            <li key={u} dir="ltr" className="text-start break-all">
              {u}
            </li>
          ))}
        </ul>
      ) : null}
      {log && running ? (
        <pre dir="ltr" className="mt-3 max-h-48 overflow-auto rounded-lg bg-muted p-3 text-start text-xs" aria-label="יומן הבדיקה">
          {log}
        </pre>
      ) : null}
      {status.logFile && !running ? <p className="mt-2 text-sm text-muted-foreground">היומן המלא נשמר בתיקיית data: {status.logFile}</p> : null}
    </section>
  );
}

export function ImportPanel() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const readOnly = useAdminReadOnly();
  const [out, setOut] = useState<{ report: ImportReport; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <section aria-labelledby="import-h" className="mb-8 rounded-[12px] bg-card p-4 ring-1 ring-border">
      <h2 id="import-h" className="text-xl font-bold text-brand-ink md:text-2xl">
        ייבוא קטלוג מחדש
      </h2>
      <p className="mb-3 text-base text-muted-foreground">קורא את קבצי הקטלוג (catalog/data) ומעדכן את הזכויות, התעריפים והציטוטים. שינויים ידניים באותם שדות יידרסו, והאימות יתאפס.</p>
      <Button
        variant="secondary"
        disabled={readOnly || pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await runCatalogImportAction();
            if (!res.ok) {
              setError(res.error);
              return;
            }
            setOut(res.data);
            notify.saved(res.data.report.errors.length ? "הייבוא הסתיים עם הערות." : "הייבוא הסתיים.");
            router.refresh();
          })
        }
      >
        {pending ? "מייבא…" : "ייבוא קטלוג מחדש"}
      </Button>
      {error ? (
        <p role="alert" className="mt-3 rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
          {error}
        </p>
      ) : null}
      {out ? (
        <div className="mt-3" data-testid="import-report">
          {out.report.errors.length > 0 ? (
            <p role="alert" className="mb-2 rounded-lg surface-attention-soft p-3 text-base text-attention-soft-foreground">
              {out.report.errors.length} הערות בקבצים. פרטים בדוח.
            </p>
          ) : null}
          <pre dir="ltr" className="max-h-72 overflow-auto rounded-lg bg-muted p-3 text-start text-xs">
            {out.text}
          </pre>
        </div>
      ) : null}
    </section>
  );
}

export function ResolveButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const readOnly = useAdminReadOnly();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={readOnly || pending}
      onClick={() =>
        start(async () => {
          const res = await resolveReviewAction(id);
          if (!res.ok) notify.error(res.error);
          else {
            notify.saved("הפריט סומן כטופל.");
            router.refresh();
          }
        })
      }
    >
      סימון כטופל
    </Button>
  );
}

/** Scrollable snapshot text with in-page search (highlights matches, jumps between them). */
export function SnapshotViewer({ text }: { text: string }) {
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const marks = useRef<(HTMLElement | null)[]>([]);
  const parts = useMemo(() => {
    const needle = q.trim();
    if (!needle) return null;
    const out: { t: string; hit: boolean }[] = [];
    const lower = text.toLowerCase();
    const n = needle.toLowerCase();
    let i = 0;
    for (let guard = 0; guard < 2000; guard++) {
      const j = lower.indexOf(n, i);
      if (j < 0) break;
      if (j > i) out.push({ t: text.slice(i, j), hit: false });
      out.push({ t: text.slice(j, j + n.length), hit: true });
      i = j + n.length;
    }
    out.push({ t: text.slice(i), hit: false });
    return out;
  }, [q, text]);
  const hits = parts?.filter((p) => p.hit).length ?? 0;
  const cur = hits ? ((idx % hits) + hits) % hits : 0;
  useEffect(() => {
    marks.current[cur]?.scrollIntoView({ block: "center" });
  }, [cur, q]);
  let k = -1;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="snap-q">חיפוש בטקסט המקור</label>
        <Input id="snap-q" type="search" placeholder="חיפוש בטקסט" value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }} className="max-w-xs" />
        {q.trim() ? (
          <>
            <span role="status" className="text-base text-muted-foreground">{hits ? `${cur + 1} מתוך ${hits}` : "לא נמצא"}</span>
            <Button variant="outline" size="sm" disabled={!hits} onClick={() => setIdx(cur - 1)}>הקודם</Button>
            <Button variant="outline" size="sm" disabled={!hits} onClick={() => setIdx(cur + 1)}>הבא</Button>
          </>
        ) : null}
      </div>
      <div className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-[12px] bg-card p-4 text-base leading-relaxed ring-1 ring-border" tabIndex={0} aria-label="טקסט המקור השמור">
        {parts
          ? parts.map((p, i) => {
              if (!p.hit) return <span key={i}>{p.t}</span>;
              k += 1;
              const mine = k;
              return (
                <mark key={i} ref={(el) => { marks.current[mine] = el; }} className={mine === cur ? "bg-primary text-primary-foreground" : "surface-attention-soft text-foreground"}>
                  {p.t}
                </mark>
              );
            })
          : text}
      </div>
    </div>
  );
}
