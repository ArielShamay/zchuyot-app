import { PageHeader, ListRow, SectionList } from "@/components/shared";
import { Bell, Database, KeyRound, UserRound, Users } from "lucide-react";
import { RunJobsButton } from "@/components/features/settings/run-jobs-button";
import { requireSession } from "@/server/session";

export const metadata = { title: "הגדרות" };

export default async function SettingsPage() {
  const { user } = await requireSession();
  const showDevTools = process.env.NODE_ENV !== "production" && user.role === "admin";
  return (
    <>
      <PageHeader title="הגדרות" description="הכל במקום אחד: מי אתם, מה מתריעים לכם, מי עוזר, ואיך שומרים על הנתונים." />
      <SectionList>
        <ListRow icon={UserRound} title="פרופיל" description="פרטי הזכאות והמשפחה שלכם" href="/settings/profile" />
        <ListRow icon={Bell} title="התראות" description="מה נשלח, איפה ומתי" href="/settings/notifications" />
        <ListRow icon={Users} title="מלווים" description="מי עוזר לכם, ובאילו הרשאות" href="/settings/helpers" />
        <ListRow icon={Database} title="הנתונים שלי" description="ייצוא, ייבוא מאקסל ומחיקה" href="/settings/data" />
        <ListRow icon={KeyRound} title="אבטחה" description="סיסמה, מכשירים מחוברים ומחיקת חשבון" href="/settings/security" />
      </SectionList>
      {showDevTools ? (
        <section className="mt-8 rounded-xl bg-card p-4 ring-1 ring-foreground/10" aria-labelledby="dev-tools">
          <h2 id="dev-tools" className="text-lg font-bold text-brand-ink">
            כלי פיתוח (מנהלים בלבד)
          </h2>
          <p className="mb-3 text-base text-muted-foreground">מריץ עכשיו את מה שהמתזמן מריץ כל בוקר ב־07:00: חישוב התראות, משימות ושליחה.</p>
          <RunJobsButton />
        </section>
      ) : null}
    </>
  );
}
