import { ageYears, parseIso, type IsoDate } from "./dates";
import type { CatalogEntitlement, FamilyMemberInput, ProfileInput } from "./types";

export type EligibilityStatus = "in_use" | "likely_eligible" | "needs_check" | "not_eligible";

export type MatchedMember = { memberId: string; name: string; ageYears: number; gradeLabelHe: string | null };

export type EligibilityResult = {
  code: string;
  status: EligibilityStatus;
  reasonsHe: string[];
  matchingMembers: MatchedMember[];
};

// ---------------- children: age + school grade ----------------

const GRADE_LETTERS = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט", "י", "יא", "יב"];

export function gradeLabelHe(grade: number | null): string | null {
  if (grade === null) return null;
  if (grade >= 1 && grade <= 12) return `כיתה ${GRADE_LETTERS[grade]}'`;
  if (grade === 0) return "גן חובה";
  if (grade === -1) return "גן טרום חובה";
  if (grade === -2) return "גן טרום טרום חובה";
  return null;
}

/**
 * Israeli school year starts on 1 September. A child who is 6 by 31 December of the calendar year in which
 * the school year starts enters grade 1. grade 0 = compulsory kindergarten, negative = younger kindergartens,
 * null = not in the school system (younger than the kindergartens or finished grade 12).
 * `override` (from the family member) wins when provided.
 */
export function schoolGrade(birth: IsoDate | null | undefined, ref: IsoDate, override?: number | null): number | null {
  if (override != null) return override;
  if (!birth) return null;
  const { y: refY, m: refM } = parseIso(ref);
  const schoolYearStart = refM >= 9 ? refY : refY - 1;
  const grade = schoolYearStart - parseIso(birth).y - 5;
  if (grade < -2 || grade > 12) return null;
  return grade;
}

export function childAgeYears(birth: IsoDate, ref: IsoDate): number {
  return ageYears(birth, ref);
}

// ---------------- matcher ----------------

export type EligibilityInput = {
  profile: ProfileInput | null;
  family: FamilyMemberInput[];
  entitlements: CatalogEntitlement[];
  /** entitlement codes the household already uses (active household_entitlement, expenses, approvals...) */
  inUseCodes?: ReadonlySet<string>;
  /** entitlement codes the user marked as not relevant */
  dismissedCodes?: ReadonlySet<string>;
  refDate: IsoDate;
};

export function matchEligibility(i: EligibilityInput): EligibilityResult[] {
  return i.entitlements.map((e) => matchOne(e, i));
}

export function matchOne(e: CatalogEntitlement, i: Omit<EligibilityInput, "entitlements">): EligibilityResult {
  const { profile, family, refDate } = i;
  const rules = e.eligibilityRules ?? {};
  const reasons: string[] = [];
  const check: string[] = [];
  let notEligible = false;
  let matchingMembers: MatchedMember[] = [];

  if (i.dismissedCodes?.has(e.code)) {
    return { code: e.code, status: "not_eligible", reasonsHe: ["סימנת שהזכות הזו לא רלוונטית עבורך."], matchingMembers };
  }

  const structured =
    rules.min_disability_percent != null ||
    rules.min_disability_percent_pre1996 != null ||
    (rules.injury_types?.length ?? 0) > 0 ||
    rules.requires_special_rating_100plus === true ||
    (rules.requires_benefit_types?.length ?? 0) > 0 ||
    rules.child_age_min != null ||
    rules.child_age_max != null;

  // disability threshold
  const pre1996 = profile?.recognizedBefore1996 === true && rules.min_disability_percent_pre1996 != null;
  const minPct = pre1996 ? rules.min_disability_percent_pre1996 : rules.min_disability_percent;
  if (minPct != null) {
    if (profile?.disabilityPercent == null) check.push("לא הוזנו אחוזי נכות בפרופיל");
    else if (profile.disabilityPercent < minPct) {
      notEligible = true;
      reasons.push(`הזכות דורשת לפחות ${minPct}% נכות, ובפרופיל מופיעים ${profile.disabilityPercent}%.`);
    } else reasons.push(`אחוזי הנכות בפרופיל (${profile.disabilityPercent}%) עומדים בסף של ${minPct}%.`);
  }

  // injury types (any-of)
  const injuries = rules.injury_types ?? [];
  if (injuries.length > 0) {
    if (!profile || profile.injuryTypes.length === 0) check.push("לא הוזן סוג הפגיעה בפרופיל");
    else if (!profile.injuryTypes.some((t) => injuries.includes(t))) {
      notEligible = true;
      reasons.push("סוג הפגיעה בפרופיל לא נכלל בתנאי הזכות.");
    } else reasons.push("סוג הפגיעה בפרופיל מתאים לתנאי הזכות.");
  }

  if (rules.requires_special_rating_100plus === true) {
    if (!profile?.special100plus) {
      notEligible = true;
      reasons.push("הזכות מיועדת למי שיש לו דרגת 100% מיוחדת.");
    } else reasons.push("יש בפרופיל דרגת 100% מיוחדת.");
  }

  const benefits = rules.requires_benefit_types ?? [];
  if (benefits.length > 0) {
    if (!profile || profile.benefitTypes.length === 0) check.push("לא הוזן סוג התגמול בפרופיל");
    else if (!profile.benefitTypes.some((t) => benefits.includes(t))) {
      notEligible = true;
      reasons.push("סוג התגמול בפרופיל לא נכלל בתנאי הזכות.");
    } else reasons.push("סוג התגמול בפרופיל מתאים לתנאי הזכות.");
  }

  // children age window
  if (rules.child_age_min != null || rules.child_age_max != null) {
    const min = rules.child_age_min ?? 0;
    const max = rules.child_age_max ?? Infinity;
    const children = family.filter((f) => f.relation === "child" && f.isActive !== false);
    const dated = children.filter((c) => c.birthDate);
    if (children.length === 0) {
      notEligible = true;
      reasons.push("הזכות מיועדת לילדים, ובפרופיל אין ילדים.");
    } else if (dated.length < children.length && dated.length === 0) {
      check.push("לא הוזנו תאריכי לידה לילדים");
    } else {
      matchingMembers = dated
        .map((c) => ({ c, age: childAgeYears(c.birthDate as IsoDate, refDate) }))
        .filter(({ age }) => age >= min && age <= max)
        .map(({ c, age }) => ({
          memberId: c.id,
          name: c.name,
          ageYears: age,
          gradeLabelHe: gradeLabelHe(schoolGrade(c.birthDate, refDate, c.schoolGradeOverride)),
        }));
      if (matchingMembers.length === 0) {
        notEligible = true;
        reasons.push(
          `אף אחד מהילדים לא בטווח הגילאים של הזכות (${min}${Number.isFinite(max) ? `–${max}` : "+"}).`,
        );
      } else reasons.push(`בגיל המתאים: ${matchingMembers.map((m) => `${m.name} (${m.ageYears})`).join(", ")}.`);
    }
  }

  if (notEligible) return { code: e.code, status: "not_eligible", reasonsHe: reasons, matchingMembers: [] };

  if (i.inUseCodes?.has(e.code)) {
    return { code: e.code, status: "in_use", reasonsHe: ["הזכות הזו כבר בשימוש אצלך.", ...reasons], matchingMembers };
  }

  if (check.length > 0) return { code: e.code, status: "needs_check", reasonsHe: [...check.map((c) => `${c}.`), ...reasons], matchingMembers };

  if (!structured) {
    return {
      code: e.code,
      status: "needs_check",
      reasonsHe: ["תנאי הזכות לא מובנים במערכת, ולכן כדאי לקרוא את תנאי הזכאות ולבדוק מול הפרופיל."],
      matchingMembers,
    };
  }
  if (rules.notes) reasons.push(`תנאים נוספים: ${rules.notes}`);
  return { code: e.code, status: "likely_eligible", reasonsHe: reasons, matchingMembers };
}
