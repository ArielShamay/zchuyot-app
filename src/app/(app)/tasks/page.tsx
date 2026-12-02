import { PageHeader } from "@/components/shared";
import { periodText } from "@/components/features/claims/labels";
import { InquiriesSection } from "@/components/features/inquiries/inquiries-section";
import { TasksView, type LinkGroups } from "@/components/features/tasks/tasks-view";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import { listClaims, listExpenses, listFamilyMembers, listProviders, listTasks, reopenDueSnoozedTasks } from "@/server/dal";
import { getEntitlementById } from "@/server/dal/catalog";
import { toTaskItems } from "@/server/services/task-items";
import { requireSession } from "@/server/session";

export const metadata = { title: "משימות ובירורים" };
export const dynamic = "force-dynamic";

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const { tenant } = await requireSession();
  const today = todayIso(new Date());
  const write = canWrite(tenant);
  if (write) await reopenDueSnoozedTasks(tenant, today);
  const [rows, claims, receipts, providers, members] = await Promise.all([
    listTasks(tenant, { limit: 500 }),
    listClaims(tenant, { limit: 200 }),
    listExpenses(tenant, { sort: "created", limit: 60 }),
    listProviders(tenant, { activeOnly: true }),
    listFamilyMembers(tenant),
  ]);
  const tasks = await toTaskItems(rows);
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const entNames = new Map(
    (await Promise.all([...new Set(receipts.map((r) => r.entitlementId))].map((id) => getEntitlementById(id))))
      .filter((e) => e !== null)
      .map((e) => [e.id, e.nameHe]),
  );
  const linkGroups: LinkGroups = [
    { title: "ספקים", options: providers.map((p) => ({ type: "provider", id: p.id, label: p.name })) },
    { title: "בני משפחה", options: members.map((m) => ({ type: "family_member", id: m.id, label: m.name })) },
    {
      title: "החזרים",
      options: receipts.map((r) => ({
        type: "expense",
        id: r.id,
        label: [`#${r.serial}`, entNames.get(r.entitlementId), memberName.get(r.familyMemberId)].filter(Boolean).join(" · "),
      })),
    },
    {
      title: "בקשות",
      options: claims.map((c) => ({ type: "claim", id: c.id, label: [c.providerName ?? "בקשה", periodText(c.periodLabel)].filter(Boolean).join(" · ") })),
    },
  ];
  const openCount = tasks.filter((t) => t.status === "open").length;

  return (
    <>
      <PageHeader title="משימות ובירורים" description="מה צריך לעשות, עד מתי וכמה זמן. ויומן השיחות מול המוקד." />
      <Tabs defaultValue={sp.tab === "inquiries" ? "inquiries" : "tasks"} dir="rtl" className="gap-6">
        <TabsList aria-label="משימות או בירורים" className="w-full sm:w-fit">
          <TabsTrigger value="tasks" className="min-h-11 flex-1 px-5 text-base">
            משימות ({openCount})
          </TabsTrigger>
          <TabsTrigger value="inquiries" className="min-h-11 flex-1 px-5 text-base">
            בירורים
          </TabsTrigger>
        </TabsList>
        <TabsContent value="tasks">
          <TasksView tasks={tasks} linkGroups={linkGroups} today={today} canWrite={write} />
        </TabsContent>
        <TabsContent value="inquiries">
          <InquiriesSection tenant={tenant} today={today} canWrite={write} />
        </TabsContent>
      </Tabs>
    </>
  );
}
