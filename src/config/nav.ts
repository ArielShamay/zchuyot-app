import {
  Banknote,
  FileText,
  FolderLock,
  Home,
  ListChecks,
  MessageSquareText,
  MoreHorizontal,
  PackageCheck,
  Plus,
  ScrollText,
  Settings,
  ShieldCheck,
  Stethoscope,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/**
 * SINGLE source of truth for navigation. Owned by the scaffold stage; later agents do not edit it.
 * - `primary`: bottom bar (mobile) and top of the sidebar (desktop). The "add" item is the central ＋.
 * - `secondary`: sidebar only on desktop; on mobile they are listed on the /more page.
 */
export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Extra path prefixes that mark this item as active. */
  match?: string[];
  kind?: "add";
};

export const primaryNav: NavItem[] = [
  { href: "/", label: "בית", icon: Home },
  { href: "/claims", label: "בקשות", icon: ScrollText, match: ["/submissions"] },
  { href: "/receipts/new", label: "הוספת קבלה", icon: Plus, kind: "add" },
  { href: "/money", label: "כסף", icon: Wallet },
  { href: "/more", label: "עוד", icon: MoreHorizontal },
];

export const secondaryNav: NavItem[] = [
  { href: "/receipts", label: "קבלות", icon: FileText },
  { href: "/submissions", label: "סל הגשה חודשי", icon: PackageCheck },
  { href: "/money/payslips", label: "תלושים", icon: Banknote },
  { href: "/rights", label: "זכויות", icon: ShieldCheck },
  { href: "/providers", label: "ספקים", icon: Stethoscope },
  { href: "/family", label: "משפחה", icon: Users },
  { href: "/documents", label: "מסמכים", icon: FolderLock },
  { href: "/tasks", label: "משימות", icon: ListChecks },
  { href: "/inquiries", label: "בירורים", icon: MessageSquareText },
  { href: "/settings", label: "הגדרות", icon: Settings },
];

export const adminNav: NavItem[] = [
  { href: "/admin", label: "ניהול", icon: ShieldCheck },
  { href: "/admin/catalog", label: "קטלוג", icon: ScrollText },
  { href: "/admin/sources", label: "מקורות רשמיים", icon: FileText },
  { href: "/admin/users", label: "משתמשים", icon: Users },
];

const navByHref = (href: string): NavItem => {
  const item = [...primaryNav, ...secondaryNav].find((i) => i.href === href);
  if (!item) throw new Error(`nav item not found: ${href}`);
  return item;
};

/** Desktop rail (112px icon-above-label bar), in display order. Reuses the items above, so labels never drift. */
export const railNav: NavItem[] = [
  "/",
  "/claims",
  "/receipts",
  "/money",
  "/rights",
  "/documents",
  "/tasks",
  "/family",
  "/settings",
].map(navByHref);

/** Desktop top-bar shortcut links: the secondary destinations that are not in the rail. */
export const topLinks: NavItem[] = ["/submissions", "/money/payslips", "/providers", "/inquiries"].map(navByHref);

/** Items shown on the mobile /more page (everything not in the bottom bar). */
export const moreNav: NavItem[] = secondaryNav;

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.href === "/") return pathname === "/";
  const prefixes = [item.href, ...(item.match ?? [])];
  return prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** Routes that don't use the app shell. */
export const publicRoutes = ["/login", "/register", "/verify", "/forgot-password", "/reset-password", "/invite"];
