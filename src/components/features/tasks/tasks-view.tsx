"use client";

import { BellRing, CheckCircle2, Circle, Link2, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  ConfirmDialog,
  DateInput,
  DeadlineChip,
  EmptyState,
  FormField,
  SegmentedChoice,
  Snooze,
  formatDate,
  notify,
  toISODate,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { NativeSelect } from "@/components/features/claims/native-select";
import {
  completeTaskAction,
  createTaskAction,
  deleteTaskAction,
  reopenTaskAction,
  snoozeTaskAction,
} from "@/server/actions/tasks";

export type TaskItem = {
  id: string;
  title: string;
  description: string | null;
  dueOn: string | null;
  status: "open" | "done" | "snoozed";
  priority: "low" | "normal" | "high";
  source: "manual" | "system";
  relatedType: string | null;
  relatedId: string | null;
};

type Priority = TaskItem["priority"];
const PRIORITY_LABEL: Record<Priority, string> = { low: "לא דחוף", normal: "רגילה", high: "דחופה" };

/** Where a related entity lives in the app. Unknown types simply have no link. */
function relatedHref(type: string | null, id: string | null): { href: string; label: string } | null {
  if (!type || !id) return null;
  switch (type) {
    case "claim":
      return { href: `/claims/${id}`, label: "לבקשה" };
    case "expense":
      return { href: `/receipts/${id}`, label: "לקבלה" };
    case "provider":
      return { href: `/providers/${id}`, label: "לספק" };
    case "inquiry":
      return { href: "/inquiries", label: "לבירורים" };
    case "payslip":
      return { href: `/money/payslips/${id}`, label: "לתלוש" };
    default:
      return null;
  }
}

type Props = {
  tasks: TaskItem[];
  claimOptions: { id: string; label: string }[];
  /** ISO today (Jerusalem), from the server. */
  today: string;
  canWrite: boolean;
};

export function TasksView({ tasks, claimOptions, today, canWrite }: Props) {
  const open = tasks.filter((t) => t.status === "open");
  const snoozed = tasks.filter((t) => t.status === "snoozed");
  const done = tasks.filter((t) => t.status === "done");
  return (
    <div className="flex flex-col gap-4">
      {canWrite ? (
        <div>
          <AddTaskDialog claimOptions={claimOptions} today={today} />
        </div>
      ) : null}
      <Tabs defaultValue="open">
        <TabsList aria-label="סינון משימות" className="w-full sm:w-fit">
          <TabsTrigger value="open" className="min-h-11 flex-1 px-4">
            פתוחות ({open.length})
          </TabsTrigger>
          <TabsTrigger value="snoozed" className="min-h-11 flex-1 px-4">
            נדחו ({snoozed.length})
          </TabsTrigger>
          <TabsTrigger value="done" className="min-h-11 flex-1 px-4">
            בוצעו ({done.length})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="open">
          <TaskList
            items={open}
            today={today}
            canWrite={canWrite}
            empty={<EmptyState title="אין משימות פתוחות ✓" description="כשיהיה משהו שכדאי לא לשכוח, הוא יופיע כאן." />}
          />
        </TabsContent>
        <TabsContent value="snoozed">
          <TaskList
            items={snoozed}
            today={today}
            canWrite={canWrite}
            empty={<EmptyState title="אין משימות שנדחו" description="משימה שתדחו תחזור אליכם ביום שבחרתם." />}
          />
        </TabsContent>
        <TabsContent value="done">
          <TaskList
            items={done}
            today={today}
            canWrite={canWrite}
            empty={<EmptyState title="עוד אין משימות שבוצעו" />}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function TaskList({ items, today, canWrite, empty }: { items: TaskItem[]; today: string; canWrite: boolean; empty: React.ReactNode }) {
  if (items.length === 0) return empty;
  return (
    <ul className="flex flex-col gap-2" data-slot="task-list">
      {items.map((t) => (
        <TaskRow key={t.id} task={t} today={today} canWrite={canWrite} />
      ))}
    </ul>
  );
}

function TaskRow({ task, today, canWrite }: { task: TaskItem; today: string; canWrite: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const link = relatedHref(task.relatedType, task.relatedId);
  const isDone = task.status === "done";

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okMsg?: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        if (okMsg) notify.success(okMsg);
        router.refresh();
      } else notify.error(res.error);
    });

  return (
    <li
      data-slot="task"
      data-source={task.source}
      data-status={task.status}
      className="flex min-h-16 items-start gap-2 rounded-[12px] bg-card p-3 ring-1 ring-border"
    >
      {canWrite ? (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            isDone
              ? run(() => reopenTaskAction({ id: task.id }), "המשימה חזרה לפתוחות")
              : run(() => completeTaskAction({ id: task.id }), "סומנה כבוצעה ✓")
          }
          aria-label={isDone ? `החזרה לפתוחות: ${task.title}` : `סימון כבוצעה: ${task.title}`}
          className="flex size-12 shrink-0 items-center justify-center rounded-full text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        >
          {isDone ? <CheckCircle2 className="size-7 text-success" aria-hidden="true" /> : <Circle className="size-7" aria-hidden="true" />}
        </button>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
        <p className={isDone ? "text-base text-muted-foreground line-through" : "text-base font-semibold text-foreground"}>{task.title}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {task.source === "system" ? (
            <span className="inline-flex items-center gap-1 inline-flex min-h-7 items-center rounded-full bg-secondary px-3 font-medium text-secondary-foreground">
              <Sparkles className="size-3.5" aria-hidden="true" />
              משימה אוטומטית
            </span>
          ) : null}
          {task.priority === "high" && !isDone ? (
            <span className="inline-flex min-h-7 items-center rounded-full surface-attention-soft px-3 font-medium text-attention-soft-foreground">דחופה</span>
          ) : null}
          {task.priority === "low" && !isDone ? <span className="text-muted-foreground">{PRIORITY_LABEL.low}</span> : null}
          {task.dueOn && !isDone ? (
            task.status === "snoozed" ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <BellRing className="size-4" aria-hidden="true" />
                נזכיר ב-{formatDate(task.dueOn)}
              </span>
            ) : (
              <DeadlineChip date={task.dueOn} now={today} />
            )
          ) : null}
          {link ? (
            <Link href={link.href} className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline underline-offset-4">
              <Link2 className="size-3.5" aria-hidden="true" />
              {link.label}
            </Link>
          ) : null}
        </div>
        {canWrite ? (
          <div className="flex flex-wrap items-center gap-1 pt-1">
            {!isDone && task.status === "open" ? (
              <Snooze
                label="תזכיר לי"
                onSnooze={(until) => run(() => snoozeTaskAction({ id: task.id, until: toISODate(until) }), "נזכיר לך בהמשך")}
                trigger={
                  <Button variant="ghost" size="sm" disabled={pending}>
                    <BellRing aria-hidden="true" />
                    תזכיר לי
                  </Button>
                }
              />
            ) : null}
            {task.status === "snoozed" ? (
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => reopenTaskAction({ id: task.id }), "המשימה חזרה לפתוחות")}>
                <RotateCcw aria-hidden="true" />
                החזרה לפתוחות
              </Button>
            ) : null}
            {task.source === "manual" ? (
              <ConfirmDialog
                title="למחוק את המשימה?"
                description="המשימה תימחק ואי אפשר לשחזר אותה."
                confirmLabel="מחיקה"
                destructive
                onConfirm={async () => {
                  const res = await deleteTaskAction({ id: task.id });
                  if (res.ok) {
                    notify.success("המשימה נמחקה");
                    router.refresh();
                  } else notify.error(res.error);
                }}
                trigger={
                  <Button variant="ghost" size="sm" disabled={pending}>
                    <Trash2 aria-hidden="true" />
                    מחיקה
                  </Button>
                }
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

function AddTaskDialog({ claimOptions, today }: { claimOptions: { id: string; label: string }[]; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [priority, setPriority] = useState<Priority>("normal");
  const [claimId, setClaimId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (!title.trim()) return setError("כדאי לתת למשימה שם קצר.");
    setError(null);
    startTransition(async () => {
      const res = await createTaskAction({ title, dueOn: dueOn || null, priority, claimId: claimId || null });
      if (res.ok) {
        notify.saved("המשימה נוספה ✓");
        setOpen(false);
        router.refresh();
      } else setError(res.error);
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setTitle("");
          setDueOn("");
          setPriority("normal");
          setClaimId("");
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="lg">
          <Plus aria-hidden="true" />
          משימה חדשה
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">משימה חדשה</DialogTitle>
          <DialogDescription className="text-base">משהו קטן שכדאי לא לשכוח.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FormField label="מה צריך לעשות" required>
            {(p) => <Input {...p} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />}
          </FormField>
          <FormField label="עד מתי" showOptional>
            {(p) => <DateInput {...p} value={dueOn} onValueChange={setDueOn} min={today} />}
          </FormField>
          <FormField label="כמה זה דחוף" group>
            <SegmentedChoice
              aria-label="כמה זה דחוף"
              value={priority}
              onValueChange={setPriority}
              columns={1}
              options={(["low", "normal", "high"] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
            />
          </FormField>
          {claimOptions.length > 0 ? (
            <FormField label="קשור לבקשה" showOptional>
              {(p) => (
                <NativeSelect {...p} value={claimId} onChange={(e) => setClaimId(e.target.value)}>
                  <option value="">לא קשור לבקשה</option>
                  {claimOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </FormField>
          ) : null}
          {error ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:flex-row-reverse sm:justify-start">
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? "שומר…" : "הוספה"}
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => setOpen(false)}>
              ביטול
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
