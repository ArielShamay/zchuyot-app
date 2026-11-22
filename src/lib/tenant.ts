import type { MembershipRole } from "@/db/schema/enums";

/** Passed as the FIRST argument to every DAL function. */
export type TenantContext = {
  userId: string;
  householdId: string;
  role: MembershipRole;
};

export function canWrite(ctx: TenantContext): boolean {
  return ctx.role === "owner" || ctx.role === "helper_edit";
}
