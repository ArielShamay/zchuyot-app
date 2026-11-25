import { Users } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared";
import { PageHeader } from "@/components/shared/page-header";
import { relationLabel } from "@/components/features/receipts/labels";
import { ActiveSwitch, AddMemberButton, EditMemberButton } from "@/components/features/family/member-dialogs";
import { ageYears, gradeLabelHe, schoolGrade, todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import { listFamilyMembers } from "@/server/dal/profile";
import { getEligibilityMap, type EligibilityEntry } from "@/server/services/eligibility";
import { requireSession } from "@/server/session";
import { listTasks } from "@/server/dal/tasks";
import { toTaskItems } from "@/server/services/task-items";
import { RelatedTasks } from "@/components/features/tasks/tasks-view";

export const metadata = { title: "משפחה" };
export const dynamic = "force-dynamic";

const STATUS_TEXT = { in_use: "בשימוש", likely_eligible: "כנראה מגיע", needs_check: "לבדיקה", not_eligible: "" } as const;

export default async function Page() {
  const { tenant } = await requireSession();
  const today = todayIso(new Date());
  const members = await listFamilyMembers(tenant, { includeInactive: true });
  let eligibility: EligibilityEntry[] = [];
  try {
    eligibility = await getEligibilityMap(tenant);
  } catch {
    eligibility = []; // the family list must work even when the catalog is not loaded
  }
  const write = canWrite(tenant);
  const taskRows = await listTasks(tenant, { relatedType: "family_member", status: ["open", "snoozed"], limit: 200 });
  const memberTasks = await toTaskItems(taskRows); // same order as taskRows
  const tasksOf = (memberId: string) => memberTasks.filter((_, i) => taskRows[i].relatedId === memberId);

  return (
    <>
      <PageHeader
        title="משפחה"
        description="מי נמצא במשק הבית, הגיל והכיתה, והזכויות שרלוונטיות לכל אחד."
        actions={write ? <AddMemberButton /> : null}
      />
      {members.length === 0 ? (
        <EmptyState icon={Users} title="עוד לא הוספת בני משפחה" description="אפשר להוסיף אותך ואת הילדים, וכך נתאים את הזכויות והקבלות." />
      ) : (
        <ul className="flex flex-col gap-4 lg:grid lg:grid-cols-2">
          {members.map((m) => {
            const age = m.birthDate ? ageYears(m.birthDate, today) : null;
            const grade = m.relation === "child" || m.schoolGradeOverride !== null ? gradeLabelHe(schoolGrade(m.birthDate, today, m.schoolGradeOverride)) : null;
            const relevant = eligibility
              .filter((e) => e.result.status !== "not_eligible" && e.result.matchingMembers.some((x) => x.memberId === m.id))
              .slice(0, 6);
            return (
              <li key={m.id} className="flex flex-col gap-4 rounded-xl bg-card p-5 ring-1 ring-border" aria-label={m.name}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-brand-ink">{m.name}</h2>
                    <p className="text-base text-muted-foreground">
                      {[relationLabel(m.relation), age !== null ? `גיל ${age}` : null, grade].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {write ? (
                    <EditMemberButton
                      id={m.id}
                      name={m.name}
                      values={{ name: m.name, relation: m.relation, birthDate: m.birthDate ?? "", schoolGradeOverride: m.schoolGradeOverride }}
                    />
                  ) : null}
                </div>
                {relevant.length > 0 ? (
                  <div>
                    <h3 className="mb-2 text-base font-bold text-brand-ink">זכויות שרלוונטיות</h3>
                    <ul className="flex flex-col">
                      {relevant.map((e) => (
                        <li key={e.entitlement.code} className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border text-base first:border-t-0">
                          <Link href={`/rights/${e.entitlement.code}`} className="text-primary underline underline-offset-4">
                            {e.entitlement.nameHe}
                          </Link>
                          <span className="rounded-full surface-accent px-3 py-0.5 text-sm font-semibold text-accent-foreground">{STATUS_TEXT[e.result.status]}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : m.birthDate && m.relation === "child" ? (
                  <p className="text-base text-muted-foreground">אין כרגע זכויות שמתאימות לגיל. נעדכן כשמשהו ישתנה.</p>
                ) : null}
                <div>
                  <h3 className="mb-2 text-base font-bold text-brand-ink">משימות</h3>
                  <RelatedTasks tasks={tasksOf(m.id)} related={{ type: "family_member", id: m.id, label: m.name }} today={today} canWrite={write} />
                </div>
                {write ? <ActiveSwitch id={m.id} name={m.name} isActive={m.isActive} /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
