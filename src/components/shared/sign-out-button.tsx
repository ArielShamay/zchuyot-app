"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { clearDeviceData } from "@/lib/device-cleanup";

/** `iconOnly`: just the icon, with "יציאה" as its accessible name (side-menu user card). */
export function SignOutButton({ className, iconOnly = false }: { className?: string; iconOnly?: boolean }) {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      className={className}
      aria-label={iconOnly ? "יציאה" : undefined}
      title={iconOnly ? "יציאה" : undefined}
      onClick={async () => {
        await clearDeviceData();
        await authClient.signOut();
        router.replace("/login");
        router.refresh();
      }}
    >
      <LogOut aria-hidden="true" />
      {iconOnly ? null : "יציאה"}
    </Button>
  );
}
