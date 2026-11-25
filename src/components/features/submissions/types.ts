import type { ClaimChannel } from "@/components/features/claims/labels";

/** Serializable view of one monthly basket (provider + entitlement + month). Built on the server. */
export type BasketReceipt = {
  id: string;
  /** running number per household (#12) */
  serial: number;
  memberName: string | null;
  /** ISO timestamp of when the receipt was entered */
  createdAt: string;
  serviceDate: string;
  receiptNumber: string | null;
  amountAgorot: number;
  expectedAgorot: number | null;
  units: number;
  /** at least one stored file is attached to the receipt */
  hasFile: boolean;
  /** files in formats the merged PDF cannot include (WebP / HEIC) */
  unsupportedFiles: number;
  /** files that will be merged */
  mergeableFiles: number;
};

export type BasketView = {
  key: string;
  providerId: string;
  providerName: string;
  entitlementId: string;
  entitlementName: string;
  /** YYYY-MM */
  month: string;
  requestedAgorot: number;
  expectedAgorot: number | null;
  unknownCount: number;
  receipts: BasketReceipt[];
  /** Official document list from the catalog (may be empty). */
  checklist: string[];
  howToApplyHe: string;
  submissionChannelHe: string | null;
  defaultChannel: ClaimChannel;
  /** Whether the official personal-area button makes sense for this entitlement. */
  showPersonalAreaButton: boolean;
  citation: { url: string; title: string | null; fetchedAt: string | null; quote: string | null } | null;
  /** Ready-to-paste text for the request description field. */
  copyText: string;
};
