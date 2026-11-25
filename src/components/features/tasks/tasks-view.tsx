"use client";

import { BellRing, CheckCircle2, Circle, Clock, Link2, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import {
  ConfirmDialog,
  DateInput,
  DeadlineChip,
  EmptyState,
  FormField,
  SegmentedChoice,
  Snooze,
  StatusPicker,
  formatDate,
  notify,
  toISODate,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/features/claims/native-select";
import { cn } from "@/lib/utils";
import {
  completeTaskAction,
  createTaskAction,
  deleteTaskAction,
  reopenTaskAction,
  setTaskStatusAction,
  snoozeTaskAction,
} from "@/server/actions/tasks";

export type TaskStatus = "open" | "done" | "snoozed";
export type RelatedType = "claim" | "expense" | "provider" | "family_member" | "inquiry";

export type TaskItem = {
  id: string;
  title: string;
  description: string | null;
  dueOn: string | null;
  estimatedMinutes: number | null;
  status: TaskStatus;
  priority: "low" | "normal" | "high";
  source: "manual" | "system";
  /** Where the linked record lives (computed on the server), or null. */
  link: { href: string; label: string } | null;
};

/** One thing a new task can be linked to. */
export type LinkOption = { type: RelatedType; id: string; label: string };
export type LinkGroups = { title: string; options: LinkOption[] }[];

type Priority = TaskItem["priority"];
const PRIORITY_LABEL: Record<Priority, string> = { low: "לא דחוף", normal: "רגילה", high: "דחופה" };

const STATUS_LABEL: Record<TaskStatus, string> = { open: "פתוחה", done: "בוצעה", snoozed: "נדחתה" };
const STATUS_CLASS: Record<TaskStatus, string> = {
  open: "bg-secondary text-secondary-foreground ring-1 ring-primary/20",
  done: "surface-success-soft text-success",
  snoozed: "bg-muted text-foreground ring-1 ring-border",
};

const DURATIONS: { value: number; label: string }[] = [
  { value: 10, label: "10 דקות" },
  { value: 30, label: "חצי שעה" },
  { value: 60, label: "שעה" },
  { value: 120, label: "שעתיים" },
  { value: 240, label: "חצי יום" },
  { value: 480, label: "יום" },
];

export function durationText(min: number | null): string | null {
  if (!min) return null;
  const known = DURATIONS.find((d) => d.value === min);
  if (known) return known.label;
  if (min < 60) return `${min} דקות`;
  const h = Math.round((min / 60) * 10) / 10;
  return `${h} שעות`;
}

type Props = {
  tasks: TaskItem[];
  linkGroups: LinkGroups;
  /** ISO today (Jerusalem), from the server. */
  today: string;
  canWrite: boolean;
};

export function TasksView({ tasks, linkGroups, today, canWrite }: Props) {
  const open = tasks.filter((t) => t.status === "open");
  const snoozed = tasks.filter((t) => t.status === "snoozed");
  const done = tasks.filter((t) => t.status === "done");
  return (
    <div className="flex flex-col gap-4">
      {canWrite ? (
        <div>
          <AddTaskDialog linkGroups={linkGroups} today={today} />
        </div>
      ) : null}
      <Tabs defaultValue="open" dir="rtl">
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
          <TaskList items={open} today={today} canWrite={canWrite} empty={<EmptyState title="אין משימות פתוחות ✓" description="כשיהיה משהו שכדאי לא לשכוח, הוא יופיע כאן." />} />
        </TabsContent>
        <TabsContent value="snoozed">
          <TaskList items={snoozed} today={today} canWrite={canWrite} empty={<EmptyState title="אין משימות שנדחו" description="משימה שנדחתה חוזרת לפתוחות ביום שבחרת." />} />
        </TabsContent>
        <TabsContent value="done">
          <TaskList items={done} today={today} canWrite={canWrite} empty={<EmptyState title="עוד אין משימות שבוצעו" />} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function TaskList({ items, today, canWrite, empty, hideLink }: { items: TaskItem[]; today: string; canWrite: boolean; empty: ReactNode; hideLink?: boolean }) {
  if (items.length === 0) return <>{empty}</>;
  return (
    <ul className="flex flex-col gap-2" data-slot="task-list">
      {items.map((t) => (
        <TaskRow key={t.id} task={t} today={today} canWrite={canWrite} hideLink={hideLink} />
      ))}
    </ul>
  );
}

function TaskRow({ task, today, canWrite, hideLink }: { task: TaskItem; today: string; canWrite: boolean; hideLink?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const isDone = task.status === "done";
  const minutes = durationText(task.estimatedMinutes);

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okMsg?: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        if (okMsg) notify.success(okMsg);
        router.refresh();
      } else notify.error(res.error);
    });

  return (
    <li data-slot="task" data-source={task.source} data-status={task.status} className="flex min-h-16 items-start gap-2 rounded-[12px] bg-card p-3 ring-1 ring-border">
      {canWrite ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => (isDone ? run(() => reopenTaskAction({ id: task.id }), "המשימה חזרה לפתוחות") : run(() => completeTaskAction({ id: task.id }), "סומנה כבוצעה ✓"))}
          aria-label={isDone ? `החזרה לפתוחות: ${task.title}` : `סימון כבוצעה: ${task.title}`}
          className="flex size-12 shrink-0 items-center justify-center rounded-full text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        >
          {isDone ? <CheckCircle2 className="size-7 text-success" aria-hidden="true" /> : <Circle className="size-7" aria-hidden="true" />}
        </button>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className={isDone ? "text-base text-muted-foreground line-through" : "text-base font-semibold text-foreground"}>{task.title}</p>
          <StatusPicker
            value={task.status}
            canWrite={canWrite}
            options={(["open", "done", "snoozed"] as const).map((s) => ({ value: s, label: s === "snoozed" ? "נדחתה (נזכיר מחר)" : STATUS_LABEL[s] }))}
            onSelectAction={(to) => setTaskStatusAction({ id: task.id, to })}
          >
            <span data-slot="task-status" className={cn("inline-flex min-h-7 items-center rounded-full px-3 text-sm font-semibold whitespace-nowrap", STATUS_CLASS[task.status])}>
              {STATUS_LABEL[task.status]}
            </span>
          </StatusPicker>
        </div>
        {task.description ? <p className="text-base whitespace-pre-line text-muted-foreground">{task.description}</p> : null}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {task.source === "system" ? (
            <span className="inline-flex min-h-7 items-center gap-1 rounded-full bg-secondary px-3 font-medium text-secondary-foreground">
              <Sparkles className="size-3.5" aria-hidden="true" />
              משימה אוטומטית
            </span>
          ) : null}
          {task.priority === "high" && !isDone ? (
            <span className="inline-flex min-h-7 items-center rounded-full surface-attention-soft px-3 font-medium text-attention-soft-foreground">דחופה</span>
          ) : null}
          {task.priority === "low" && !isDone ? <span className="text-muted-foreground">{PRIORITY_LABEL.low}</span> : null}
          {minutes && !isDone ? (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Clock className="size-4" aria-hidden="true" />
              {minutes}
            </span>
          ) : null}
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
          {task.link && !hideLink ? (
            <Link href={task.link.href} className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline underline-offset-4">
              <Link2 className="size-3.5" aria-hidden="true" />
              {task.link.label}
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

type AddProps = {
  today: string;
  /** Choices for "קשור ל…" (task page). */
  linkGroups?: LinkGroups;
  /** Opened from a record: the task is linked to it and the choice is hidden. */
  fixed?: LinkOption;
  trigger?: ReactNode;
};

export function AddTaskDialog({ today, linkGroups = [], fixed, trigger }: AddProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [minutes, setMinutes] = useState("");
  const [priority, setPriority] = useState<Priority>("normal");
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const hasLinks = !fixed && linkGroups.some((g) => g.options.length > 0);

  const submit = () => {
    if (!title.trim()) return setError("כדאי לתת למשימה שם קצר.");
    setError(null);
    const [type, id] = fixed ? [fixed.type, fixed.id] : link ? (link.split(":") as [RelatedType, string]) : [null, null];
    startTransition(async () => {
      const res = await createTaskAction({
        title,
        description: description || null,
        dueOn: dueOn || null,
        estimatedMinutes: minutes ? Number(minutes) : null,
        priority,
        relatedType: type,
        relatedId: id,
      });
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
          setDescription("");
          setDueOn("");
          setMinutes("");
          setPriority("normal");
          setLink("");
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="lg">
            <Plus aria-hidden="true" />
            משימה חדשה
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">משימה חדשה</DialogTitle>
          <DialogDescription className="text-base">{fixed ? `קשורה ל: ${fixed.label}` : "מה צריך לעשות, עד מתי וכמה זמן זה ייקח."}</DialogDescription>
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
          <FormField label="פירוט" showOptional>
            {(p) => <Textarea {...p} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="עד מתי" showOptional>
              {(p) => <DateInput {...p} value={dueOn} onValueChange={setDueOn} min={today} />}
            </FormField>
            <FormField label="כמה זמן ייקח" showOptional>
              {(p) => (
                <NativeSelect {...p} value={minutes} onChange={(e) => setMinutes(e.target.value)}>
                  <option value="">לא ידוע</option>
                  {DURATIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </FormField>
          </div>
          <FormField label="כמה זה דחוף" group>
            <SegmentedChoice
              aria-label="כמה זה דחוף"
              value={priority}
              onValueChange={setPriority}
              columns={1}
              options={(["low", "normal", "high"] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
            />
          </FormField>
          {hasLinks ? (
            <FormField label="קשור ל…" showOptional description="המשימה תופיע גם בכרטיס של מה שבחרת.">
              {(p) => (
                <NativeSelect {...p} value={link} onChange={(e) => setLink(e.target.value)}>
                  <option value="">לא קשור לשום דבר</option>
                  {linkGroups
                    .filter((g) => g.options.length > 0)
                    .map((g) => (
                      <optgroup key={g.title} label={g.title}>
                        {g.options.map((o) => (
                          <option key={`${o.type}:${o.id}`} value={`${o.type}:${o.id}`}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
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

/** Open tasks of one record (receipt, claim, provider, family member) + "+ משימה" linked to it. */
export function RelatedTasks({ tasks, related, today, canWrite }: { tasks: TaskItem[]; related: LinkOption; today: string; canWrite: boolean }) {
  return (
    <div className="flex flex-col gap-3" data-testid="related-tasks">
      <TaskList
        items={tasks}
        today={today}
        canWrite={canWrite}
        hideLink
        empty={<p className="text-base text-muted-foreground">אין משימות פתוחות כאן.</p>}
      />
      {canWrite ? (
        <div>
          <AddTaskDialog
            today={today}
            fixed={related}
            trigger={
              <Button variant="outline">
                <Plus aria-hidden="true" />
                משימה
              </Button>
            }
          />
        </div>
      ) : null}
    </div>
  );
}
