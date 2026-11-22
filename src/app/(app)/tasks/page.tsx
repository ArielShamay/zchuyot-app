import { PageHeader } from "@/components/shared";
import { periodText } from "@/components/features/claims/labels";
import { TasksView, type TaskItem } from "@/components/features/tasks/tasks-view";
import { todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import { listClaims, listTasks } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "משימות" };
export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const { tenant } = await requireSession();
  const [rows, claims] = await Promise.all([listTasks(tenant, { limit: 500 }), listClaims(tenant, { limit: 500 })]);
  const tasks: TaskItem[] = rows.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    dueOn: t.dueOn,
    status: t.status,
    priority: t.priority,
    source: t.source,
    relatedType: t.relatedType,
    relatedId: t.relatedId,
  }));
  const claimOptions = claims.map((c) => ({
    id: c.id,
    label: [c.providerName ?? "בקשה", periodText(c.periodLabel)].filter(Boolean).join(" · "),
  }));
  return (
    <>
      <PageHeader title="משימות" description="דברים קטנים שכדאי לא לשכוח, עם תאריך ותזכורת." />
      <TasksView tasks={tasks} claimOptions={claimOptions} today={todayIso(new Date())} canWrite={canWrite(tenant)} />
    </>
  );
}
