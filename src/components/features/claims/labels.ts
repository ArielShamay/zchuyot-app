import { formatDate, formatMonth } from "@/components/shared/format";
import type { ClaimStatus } from "@/lib/domain-types";

/** Hebrew labels and small helpers shared by claims / submissions / inquiries / tasks. Pure, safe on client and server. */

export const CLAIM_CHANNELS = ["personal_area", "email", "mail", "district_clinic", "shikum_me", "other"] as const;
export type ClaimChannel = (typeof CLAIM_CHANNELS)[number];
export const CLAIM_CHANNEL_LABEL: Record<ClaimChannel, string> = {
  personal_area: "אזור אישי באתר",
  email: "מייל",
  mail: "דואר",
  district_clinic: "לשכת שיקום מחוזית",
  shikum_me: "אפליקציית Shikum.Me",
  other: "אחר",
};

export const GAP_REASONS = [
  "rate_cap",
  "annual_cap",
  "over_quota",
  "in_transit",
  "missing_document",
  "wrong_classification",
  "unknown",
] as const;
export type GapReasonValue = (typeof GAP_REASONS)[number];
export const GAP_REASON_LABEL: Record<GapReasonValue, string> = {
  rate_cap: "תקרת תעריף",
  annual_cap: "תקרה שנתית",
  over_quota: "מעבר למכסה",
  in_transit: "עוד בדרך",
  missing_document: "חסר מסמך",
  wrong_classification: "סיווג לא נכון",
  unknown: "לא ברור",
};

export const INQUIRY_CHANNELS = ["phone", "email", "visit", "personal_area"] as const;
export type InquiryChannelValue = (typeof INQUIRY_CHANNELS)[number];
export const INQUIRY_CHANNEL_LABEL: Record<InquiryChannelValue, string> = {
  phone: "שיחת טלפון",
  email: "מייל",
  visit: "ביקור",
  personal_area: "אזור אישי",
};

/** User-language sections of the claims list. */
export type ClaimSection = "action" | "waiting" | "done";
export const CLAIM_SECTION_TITLE: Record<ClaimSection, string> = {
  action: "צריך לפעול",
  waiting: "הוגשו, מחכות לתשובה",
  done: "הושלמו",
};
export const CLAIM_SECTION_DESCRIPTION: Record<ClaimSection, string> = {
  action: "להשלים, להגיש או להחליט",
  waiting: "הוגשו, והאגף מטפל",
  done: "שולמו או נסגרו",
};
export const CLAIM_SECTIONS: ClaimSection[] = ["action", "waiting", "done"];

export function sectionOf(status: ClaimStatus): ClaimSection {
  switch (status) {
    case "draft":
    case "ready":
    case "needs_completion":
    case "rejected":
    case "partially_paid":
      return "action";
    case "submitted":
    case "in_review":
    case "approved":
    case "appealed":
      return "waiting";
    default:
      return "done";
  }
}

/** "2026-10" -> "אוקטובר 2026"; free text is returned as is. */
export function periodText(periodLabel: string | null | undefined): string {
  if (!periodLabel) return "";
  return /^\d{4}-\d{2}$/.test(periodLabel) ? formatMonth(periodLabel) : periodLabel;
}

/** ISO date (yyyy-MM-dd) of a Date in local time. */
export function isoOf(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  return typeof d === "string" ? d.slice(0, 10) : formatIso(d);
}

function formatIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const dateText = (d: Date | string | null | undefined): string => (d ? formatDate(d) : "");

/** Whole days from `from` to `to` (calendar days). */
export function daysSince(from: Date | string, to: Date = new Date()): number {
  const a = new Date((typeof from === "string" ? from.slice(0, 10) : formatIso(from)) + "T00:00:00");
  const b = new Date(formatIso(to) + "T00:00:00");
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** Group colours (spec section 5): bar/square colour, heading colour. */
export const CLAIM_SECTION_COLOR: Record<ClaimSection, { bar: string; heading: string }> = {
  action: { bar: "#A66811", heading: "#7A4B0C" },
  waiting: { bar: "#265EB4", heading: "#283194" },
  done: { bar: "#45C18B", heading: "#1F6B49" },
};
