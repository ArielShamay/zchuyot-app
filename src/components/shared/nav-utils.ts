import type { NavItem } from "@/config/nav";

/** Returns the href of the item that best matches the path (longest matching prefix wins). */
export function activeHref(pathname: string, items: NavItem[]): string | null {
  let best: { href: string; len: number } | null = null;
  for (const item of items) {
    const prefixes = item.href === "/" ? [] : [item.href, ...(item.match ?? [])];
    const hit =
      (item.href === "/" && pathname === "/") ||
      prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
    if (hit) {
      const len = item.href.length;
      if (!best || len > best.len) best = { href: item.href, len };
    }
  }
  return best?.href ?? null;
}
