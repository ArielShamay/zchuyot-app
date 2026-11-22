import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card } from "@/components/ui/card";
import { moreNav } from "@/config/nav";
import { SignOutButton } from "@/components/shared/sign-out-button";
import { ThemeToggle } from "@/components/shared/theme-toggle";

export const metadata = { title: "עוד" };

export default function MorePage() {
  return (
    <>
      <PageHeader title="עוד" description="כל השאר במקום אחד." />
      <Card className="p-2">
        <ul>
          {moreNav.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex min-h-14 items-center gap-3 rounded-lg px-3 text-base hover:bg-muted"
                >
                  <Icon className="size-5 text-primary" aria-hidden="true" />
                  <span className="flex-1">{item.label}</span>
                  <ChevronLeft className="size-5 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
      <div className="mt-4 flex items-center justify-between">
        <ThemeToggle />
        <SignOutButton />
      </div>
    </>
  );
}
