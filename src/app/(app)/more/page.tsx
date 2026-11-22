import { PageHeader, ListRow, SectionList } from "@/components/shared";
import { moreNav } from "@/config/nav";
import { SignOutButton } from "@/components/shared/sign-out-button";

export const metadata = { title: "עוד" };

export default function MorePage() {
  return (
    <>
      <PageHeader title="עוד" description="כל השאר במקום אחד." />
      <SectionList>
        {moreNav.map((item) => (
          <ListRow key={item.href} href={item.href} icon={item.icon} title={item.label} />
        ))}
      </SectionList>
      <div className="mt-6 flex items-center justify-between gap-3">
        <SignOutButton />
      </div>
    </>
  );
}
