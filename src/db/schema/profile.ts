import { boolean, date, index, integer, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { householdCol, idCol, timestamps } from "./columns";
import { familyRelationEnum } from "./domain-enums";

/** One per household. */
export const eligibilityProfiles = pgTable(
  "eligibility_profiles",
  {
    id: idCol(),
    householdId: householdCol(),
    disabilityPercent: integer("disability_percent"),
    special100plus: boolean("special_rating_100plus").notNull().default(false),
    injuryTypes: text("injury_types").array().notNull().default([]),
    recognizedAt: date("recognized_at", { mode: "string" }),
    recognizedBefore1996: boolean("recognized_before_1996").notNull().default(false),
    benefitTypes: text("benefit_types").array().notNull().default([]),
    district: text("district"),
    isSingleParent: boolean("is_single_parent").notNull().default(false),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [uniqueIndex("eligibility_profiles_household_uq").on(t.householdId)],
);

export const familyMembers = pgTable(
  "family_members",
  {
    id: idCol(),
    householdId: householdCol(),
    name: text("name").notNull(),
    relation: familyRelationEnum("relation").notNull(),
    birthDate: date("birth_date", { mode: "string" }),
    /** 0 = compulsory kindergarten, 1..12 = grades; null = computed from birth date. */
    schoolGradeOverride: integer("school_grade_override"),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [index("family_members_household_idx").on(t.householdId, t.isActive)],
);
