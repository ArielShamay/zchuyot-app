import { pgEnum } from "drizzle-orm/pg-core";

export const membershipRoleEnum = pgEnum("membership_role", [
  "owner",
  "helper_edit",
  "helper_view",
]);

export const MEMBERSHIP_ROLES = ["owner", "helper_edit", "helper_view"] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

/** Platform-level role stored on user.role (text column, validated in code). */
export const PLATFORM_ROLES = ["user", "content_editor", "admin"] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];
