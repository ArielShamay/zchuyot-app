"use client";

import { Download, FileArchive, FileSpreadsheet } from "lucide-react";
import { useRouter } from "next/navigation";
import { PageSection } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { clearDeviceData } from "@/lib/device-cleanup";
import { deleteHouseholdAction } from "@/server/actions/data";
import { DeleteWithConfirm } from "./delete-with-confirm";

export function ExportSection() {
  return (
    <PageSection title="ייצוא הנתונים" description="מורידים עותק מלא שלכם: קובץ אקסל עם כל הטבלאות (בשקלים), ותיקייה עם המסמכים המפוענחים.">
      <div className="flex flex-wrap gap-2">
        <Button asChild size="lg">
          <a href="/api/export" download data-testid="export-zip">
            <FileArchive aria-hidden="true" />
            הורדה מלאה (ZIP)
          </a>
        </Button>
        <Button asChild variant="outline" size="lg">
          <a href="/api/export?format=xlsx" download data-testid="export-xlsx">
            <FileSpreadsheet aria-hidden="true" />
            אקסל בלבד
          </a>
        </Button>
      </div>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Download className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        הקובץ כולל מסמכים אישיים בלי הצפנה. כדאי לשמור אותו במקום בטוח.
      </p>
    </PageSection>
  );
}

export function DangerSection({ isOwner }: { isOwner: boolean }) {
  const router = useRouter();
  if (!isOwner) {
    return (
      <PageSection title="מחיקה">
        <p className="text-base text-muted-foreground">רק בעלים של משק הבית יכולים למחוק אותו. אפשר לצאת ממשק הבית בעמוד המלווים, או למחוק את החשבון בעמוד האבטחה.</p>
      </PageSection>
    );
  }
  return (
    <PageSection title="מחיקת משק הבית" description="מוחקת לצמיתות את כל הקבלות, הבקשות, התשלומים והמסמכים, לכל המשתמשים במשק הבית, ואת החשבון שלך. אי אפשר לשחזר.">
      <DeleteWithConfirm
        triggerLabel="מחיקת משק הבית וכל הנתונים"
        title="למחוק הכל לצמיתות?"
        description="הפעולה מוחקת את כל נתוני משק הבית וגם את החשבון שלך. מומלץ קודם להוריד עותק מלא."
        onDelete={async (input) => {
          const res = await deleteHouseholdAction(input);
          if (res.ok) {
            await clearDeviceData();
            await authClient.signOut().catch(() => undefined);
            router.replace("/login");
            router.refresh();
          }
          return res;
        }}
      />
    </PageSection>
  );
}
