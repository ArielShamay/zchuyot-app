import { PageHeader } from "@/components/shared";
import { OnboardingWizard } from "@/components/features/onboarding/onboarding-wizard";
import { loadProfileInitial } from "@/components/features/onboarding/load-profile";

import { listFamilyMembers, listProviders } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "היכרות קצרה" };

export default async function Page() {
  const { tenant } = await requireSession();
  const [profile, family, providers] = await Promise.all([loadProfileInitial(tenant), listFamilyMembers(tenant), listProviders(tenant, { activeOnly: true })]);
  return (
    <>
      <PageHeader title="היכרות קצרה" description="כמה שאלות כדי להתאים לך את הזכויות. אפשר לדלג על כל שלב ולחזור אליו אחר כך." />
      <OnboardingWizard
        profile={profile}
        members={family.filter((m) => m.relation !== "self").map((m) => ({ id: m.id, name: m.name, relation: m.relation, birthDate: m.birthDate }))}
        providers={providers.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))}
      />
    </>
  );
}
