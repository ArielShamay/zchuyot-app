import { PageHeader, formatDate } from "@/components/shared";
import { HelpersPanel } from "@/components/features/settings/helpers-panel";
import { listInvitations, listMembers } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "מלווים" };

export default async function HelpersPage() {
  const { tenant } = await requireSession();
  const isOwner = tenant.role === "owner";
  const [members, invitations] = await Promise.all([listMembers(tenant), isOwner ? listInvitations(tenant) : Promise.resolve([])]);
  return (
    <>
      <PageHeader title="מלווים" description="אנשים שעוזרים לך לעקוב אחרי הבקשות. אפשר לתת צפייה בלבד, או גם עריכה." />
      <HelpersPanel
        isOwner={isOwner}
        members={members.map((m) => ({ membershipId: m.membershipId, userId: m.userId, name: m.name, email: m.email, role: m.role, isMe: m.userId === tenant.userId }))}
        invitations={invitations
          .filter((i): i is typeof i & { role: "helper_edit" | "helper_view" } => i.role !== "owner")
          .map((i) => ({ id: i.id, email: i.email, role: i.role, expiresLabel: formatDate(i.expiresAt) }))}
      />
    </>
  );
}
