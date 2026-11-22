import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UsersTable } from "@/components/features/admin/users-table";
import { listUsers } from "@/server/admin/users";
import { requireAdmin } from "@/server/session";

export const metadata = { title: "משתמשים" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireAdmin();
  // Users management is for platform admins only (content editors are sent back to the admin home).
  if (s.user.role !== "admin") redirect("/admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const users = await listUsers({ userId: s.user.id, platformRole: s.user.role }, { q });
  return (
    <>
      <PageHeader title="משתמשים" description="תפקידים וחסימות. כאן אין גישה לנתוני משק הבית." />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-2" aria-label="חיפוש משתמשים">
        <label className="flex min-w-64 flex-col gap-1 text-base">
          חיפוש לפי שם או מייל
          <Input type="search" name="q" defaultValue={q} />
        </label>
        <Button type="submit">חיפוש</Button>
      </form>
      <p className="mb-2 text-base text-muted-foreground" role="status">{users.length} משתמשים</p>
      <UsersTable
        selfId={s.user.id}
        users={users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, banned: u.banned, createdAt: u.createdAt.toISOString(), householdCount: u.householdCount }))}
      />
    </>
  );
}
