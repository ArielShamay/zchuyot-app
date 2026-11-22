"use client";

import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { runDailyJobsNowAction } from "@/server/actions/settings";

export function RunJobsButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      data-testid="run-daily-jobs"
      onClick={() =>
        start(async () => {
          const res = await runDailyJobsNowAction();
          if (res.ok) {
            notify.success(`הושלם: ${res.data.households} משקי בית, ${res.data.notificationsCreated} התראות חדשות, ${res.data.tasksCreated} משימות חדשות.`);
            router.refresh();
          } else notify.error(res.error);
        })
      }
    >
      <Play aria-hidden="true" />
      הרצת המשימות היומיות עכשיו
    </Button>
  );
}
