import type { TaskItem } from "@/components/features/tasks/tasks-view";
import type { TaskRow } from "@/server/dal/tasks";
import { getEntitlementById } from "@/server/dal/catalog";

/** Where a task's linked record lives in the app. Unknown types simply have no link. */
function linkFor(type: string | null, id: string | null, entCodes: Map<string, string>): TaskItem["link"] {
  if (!type || !id) return null;
  switch (type) {
    case "claim":
      return { href: `/claims/${id}`, label: "לבקשה" };
    case "expense":
      return { href: `/receipts/${id}`, label: "לקבלה" };
    case "provider":
      return { href: `/providers/${id}`, label: "לספק" };
    case "family_member":
      return { href: "/family", label: "למשפחה" };
    case "inquiry":
      return { href: "/tasks?tab=inquiries", label: "לבירור" };
    case "payslip":
      return { href: `/money/payslips/${id}`, label: "לתלוש" };
    case "entitlement": {
      const code = entCodes.get(id);
      return code ? { href: `/rights/${encodeURIComponent(code)}`, label: "לזכות" } : { href: "/rights", label: "לזכויות" };
    }
    default:
      return null;
  }
}

/** DB rows -> the shape the task list renders (with a link to the related record). */
export async function toTaskItems(rows: TaskRow[]): Promise<TaskItem[]> {
  const entIds = [...new Set(rows.filter((r) => r.relatedType === "entitlement" && r.relatedId).map((r) => r.relatedId!))];
  const ents = await Promise.all(entIds.map((id) => getEntitlementById(id)));
  const entCodes = new Map(ents.filter((e) => e !== null).map((e) => [e.id, e.code]));
  return rows.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    dueOn: t.dueOn,
    estimatedMinutes: t.estimatedMinutes,
    status: t.status,
    priority: t.priority,
    source: t.source,
    link: linkFor(t.relatedType, t.relatedId, entCodes),
  }));
}

/** Open / snoozed tasks linked to one record, ready for <RelatedTasks/>. */
export async function loadRelatedTasks(tenant: import("@/lib/tenant").TenantContext, relatedType: string, relatedId: string): Promise<TaskItem[]> {
  const { listTasks } = await import("@/server/dal/tasks");
  return toTaskItems(await listTasks(tenant, { relatedType, relatedId, status: ["open", "snoozed"], limit: 50 }));
}
