"use client";

import { BellRing, CheckCircle2, Circle, Clock, History, Link2, Pencil, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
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
  formatDateTime,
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
  addTaskNoteAction,
  completeTaskAction,
  createTaskAction,
  getTaskHistoryAction,
  updateTaskAction,
  type TaskHistoryItem,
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
  const [detailsOpen, setDetailsOpen] = useState(false);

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
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            className={cn(
              "min-h-11 rounded text-start underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
              isDone ? "text-base text-muted-foreground line-through" : "text-base font-semibold text-foreground",
            )}
            aria-label={`פתיחת המשימה: ${task.title}`}
          >
            {task.title}
          </button>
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
            <Button variant="ghost" size="sm" onClick={() => setDetailsOpen(true)}>
              <History aria-hidden="true" />
              עדכון והיסטוריה
            </Button>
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
      <TaskDetailsDialog task={task} today={today} canWrite={canWrite} open={detailsOpen} onOpenChange={setDetailsOpen} />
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
  /** Edit an existing task instead of creating one. */
  editing?: TaskItem;
  /** Controlled open state (used when editing from the task details). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function AddTaskDialog({ today, linkGroups = [], fixed, trigger, editing, open: openProp, onOpenChange }: AddProps) {
  const router = useRouter();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (v: boolean) => (onOpenChange ? onOpenChange(v) : setOpenState(v));
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(editing?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [dueOn, setDueOn] = useState(editing?.dueOn ?? "");
  const [minutes, setMinutes] = useState(editing?.estimatedMinutes ? String(editing.estimatedMinutes) : "");
  const [priority, setPriority] = useState<Priority>(editing?.priority ?? "normal");
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const hasLinks = !fixed && !editing && linkGroups.some((g) => g.options.length > 0);

  // A closed dialog keeps what was typed (closing by mistake loses nothing); the form clears only after saving.
  const clear = () => {
    setTitle("");
    setDescription("");
    setDueOn("");
    setMinutes("");
    setPriority("normal");
    setLink("");
    setError(null);
  };

  const submit = () => {
    if (!title.trim()) return setError("כדאי לתת למשימה שם קצר.");
    setError(null);
    const [type, id] = fixed ? [fixed.type, fixed.id] : link ? (link.split(":") as [RelatedType, string]) : [null, null];
    const common = { title, description: description || null, dueOn: dueOn || null, estimatedMinutes: minutes ? Number(minutes) : null, priority };
    startTransition(async () => {
      const res = editing ? await updateTaskAction({ id: editing.id, ...common }) : await createTaskAction({ ...common, relatedType: type, relatedId: id });
      if (res.ok) {
        notify.saved(editing ? "המשימה עודכנה ✓" : "המשימה נוספה ✓");
        setOpen(false);
        if (!editing) clear();
        router.refresh();
      } else setError(res.error);
    });
  };

  const quick = [
    { label: "היום", value: today },
    { label: "מחר", value: addDaysIso(today, 1) },
    { label: "בעוד שבוע", value: addDaysIso(today, 7) },
  ];

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v && editing) {
          setTitle(editing.title);
          setDescription(editing.description ?? "");
          setDueOn(editing.dueOn ?? "");
          setMinutes(editing.estimatedMinutes ? String(editing.estimatedMinutes) : "");
          setPriority(editing.priority);
          setError(null);
        }
      }}
    >
      {trigger !== undefined || !editing ? (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button size="lg">
              <Plus aria-hidden="true" />
              משימה חדשה
            </Button>
          )}
        </DialogTrigger>
      ) : null}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">{editing ? "עריכת משימה" : "משימה חדשה"}</DialogTitle>
          <DialogDescription className="text-base">
            {editing ? "השינויים יירשמו בהיסטוריה של המשימה." : fixed ? `קשורה ל: ${fixed.label}` : "מה צריך לעשות, עד מתי וכמה זמן זה ייקח."}
          </DialogDescription>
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
          <FormField label="עד מתי" showOptional>
            {(p) => (
              <div className="flex flex-col gap-2">
                <DateInput {...p} value={dueOn} onValueChange={setDueOn} />
                <div className="flex flex-wrap gap-2" role="group" aria-label="בחירה מהירה של מועד">
                  {quick.map((q) => (
                    <Button
                      key={q.label}
                      type="button"
                      size="sm"
                      variant={dueOn === q.value ? "default" : "outline"}
                      aria-pressed={dueOn === q.value}
                      onClick={() => setDueOn(q.value)}
                    >
                      {q.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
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
            <FormField label="קשור לספק, לבן משפחה או להחזר" showOptional description="המשימה תופיע גם בכרטיס של מה שבחרת.">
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
              {pending ? "שומר…" : editing ? "שמירת השינויים" : "הוספה"}
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => setOpen(false)}>
              סגירה
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const FIELD_LABEL: Record<string, string> = {
  title: "שם",
  description: "פירוט",
  dueOn: "עד מתי",
  estimatedMinutes: "כמה זמן",
  priority: "דחיפות",
  status: "סטטוס",
};

function valueText(field: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "ריק";
  if (field === "dueOn") return formatDate(String(v));
  if (field === "status") return STATUS_LABEL[v as TaskStatus] ?? String(v);
  if (field === "priority") return PRIORITY_LABEL[v as Priority] ?? String(v);
  if (field === "estimatedMinutes") return durationText(Number(v)) ?? String(v);
  return String(v);
}

function historyLine(e: TaskHistoryItem): { title: string; detail?: string } {
  if (e.kind === "created") return { title: "המשימה נוצרה" };
  if (e.kind === "note") return { title: "עדכון", detail: e.note ?? "" };
  const changes = Object.entries(e.changes ?? {});
  if (e.kind === "status" && changes.length === 1 && changes[0][0] === "status") return { title: `סטטוס: ${valueText("status", changes[0][1][1])}` };
  return {
    title: e.kind === "status" ? "שינוי סטטוס" : "המשימה נערכה",
    detail: changes.map(([f, [a, b]]) => `${FIELD_LABEL[f] ?? f}: ${valueText(f, a)} ← ${valueText(f, b)}`).join("\n"),
  };
}

/** Task details: everything about the task, its full history, a free-text update and editing. */
function TaskDetailsDialog({
  task,
  today,
  canWrite,
  open,
  onOpenChange,
}: {
  task: TaskItem;
  today: string;
  canWrite: boolean;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const router = useRouter();
  const [history, setHistory] = useState<TaskHistoryItem[] | null>(null);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [editOpen, setEditOpen] = useState(false);

  const load = () =>
    startTransition(async () => {
      const res = await getTaskHistoryAction({ id: task.id });
      setHistory(res.ok ? res.data : []);
    });

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the dialog opens or the task changes
  }, [open, task]);

  const saveNote = () => {
    if (!note.trim()) return;
    startTransition(async () => {
      const res = await addTaskNoteAction({ id: task.id, note });
      if (res.ok) {
        notify.saved("העדכון נרשם ✓");
        setNote("");
        const h = await getTaskHistoryAction({ id: task.id });
        setHistory(h.ok ? h.data : []);
        router.refresh();
      } else notify.error(res.error);
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" data-testid="task-details">
          <DialogHeader>
            <DialogTitle className="text-lg">{task.title}</DialogTitle>
            <DialogDescription className="text-base">
              {STATUS_LABEL[task.status]}
              {task.dueOn ? ` · עד ${formatDate(task.dueOn)}` : ""}
              {task.estimatedMinutes ? ` · ${durationText(task.estimatedMinutes)}` : ""}
              {task.priority === "high" ? " · דחופה" : ""}
            </DialogDescription>
          </DialogHeader>
          {task.description ? <p className="text-base whitespace-pre-line">{task.description}</p> : null}
          {task.link ? (
            <Link href={task.link.href} className="inline-flex min-h-11 w-fit items-center gap-1 font-medium text-primary underline underline-offset-4">
              <Link2 className="size-3.5" aria-hidden="true" />
              {task.link.label}
            </Link>
          ) : null}

          {canWrite ? (
            <div className="flex flex-col gap-2">
              <FormField label="הוספת עדכון" description="למשל: דיברתי עם אודי, הוא יטפל בזה כשיחזור.">
                {(p) => <Textarea {...p} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-testid="task-note" />}
              </FormField>
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={pending || !note.trim()} onClick={saveNote}>
                  {pending ? "שומר…" : "רישום העדכון"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setEditOpen(true)} data-testid="task-edit">
                  <Pencil aria-hidden="true" />
                  עריכה
                </Button>
              </div>
            </div>
          ) : null}

          <section aria-labelledby={`h-${task.id}`} className="flex flex-col gap-2">
            <h3 id={`h-${task.id}`} className="text-base font-bold text-brand-ink">
              היסטוריה
            </h3>
            {history === null ? (
              <p className="text-base text-muted-foreground">טוען…</p>
            ) : history.length === 0 ? (
              <p className="text-base text-muted-foreground">עוד אין עדכונים.</p>
            ) : (
              <ol className="flex flex-col gap-2" data-testid="task-history">
                {history.map((e) => {
                  const line = historyLine(e);
                  return (
                    <li key={e.id} className="rounded-lg bg-muted/50 px-3 py-2">
                      <p className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-semibold">{line.title}</span>
                        <span className="text-sm text-muted-foreground tabular-nums">
                          {formatDateTime(e.at)}
                          {e.actorName ? ` · ${e.actorName}` : ""}
                        </span>
                      </p>
                      {line.detail ? <p className="text-base whitespace-pre-line">{line.detail}</p> : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </DialogContent>
      </Dialog>
      {canWrite ? <AddTaskDialog today={today} editing={task} open={editOpen} onOpenChange={setEditOpen} /> : null}
    </>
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
