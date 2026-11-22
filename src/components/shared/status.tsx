import {
  Archive,
  BadgeCheck,
  CircleCheck,
  CircleDashed,
  CircleOff,
  ClipboardList,
  FilePen,
  Hourglass,
  PackageCheck,
  Scale,
  Send,
  ArrowLeft,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Mirrors the claim state machine (spec chapter 7). Keep in sync with src/lib/engines/claimStateMachine. */
export const claimStatuses = [
  "draft",
  "ready",
  "submitted",
  "in_review",
  "needs_completion",
  "approved",
  "partially_paid",
  "paid",
  "closed",
  "rejected",
  "appealed",
] as const;
export type ClaimStatus = (typeof claimStatuses)[number];

type Tone = "neutral" | "info" | "attention" | "success";

type StatusMeta = { label: string; icon: LucideIcon; tone: Tone; nextStep: string | null };

/** Labels, icon, tone and the default "next step" copy for each status (from the spec's lifecycle table). */
export const claimStatusMeta: Record<ClaimStatus, StatusMeta> = {
  draft: { label: "טיוטה", icon: FilePen, tone: "neutral", nextStep: "להשלים מסמכים חסרים" },
  ready: { label: "מוכנה להגשה", icon: PackageCheck, tone: "info", nextStep: "להגיש באזור האישי" },
  submitted: { label: "הוגשה", icon: Send, tone: "info", nextStep: "לחכות לתשובה מהאגף" },
  in_review: { label: "בטיפול", icon: Hourglass, tone: "info", nextStep: "לחכות, האגף מטפל בבקשה" },
  needs_completion: {
    label: "נדרשת השלמה",
    icon: ClipboardList,
    tone: "attention",
    nextStep: "לבצע את ההשלמה שהאגף ביקש",
  },
  approved: { label: "אושרה", icon: CircleCheck, tone: "success", nextStep: "לחכות לתלוש הקרוב" },
  partially_paid: {
    label: "שולמה חלקית",
    icon: CircleDashed,
    tone: "attention",
    nextStep: "לבדוק את סיבת הפער",
  },
  paid: { label: "שולמה", icon: BadgeCheck, tone: "success", nextStep: null },
  closed: { label: "נסגרה", icon: Archive, tone: "neutral", nextStep: null },
  rejected: {
    label: "נדחתה",
    icon: CircleOff,
    tone: "attention",
    nextStep: "להחליט: לקבל, להשיג או לערער",
  },
  appealed: { label: "בערעור / השגה", icon: Scale, tone: "info", nextStep: "לעקוב אחרי הטיפול בערעור" },
};

export const claimStatusLabel = (s: ClaimStatus) => claimStatusMeta[s].label;

const toneClass: Record<Tone, string> = {
  neutral: "bg-muted text-foreground ring-1 ring-foreground/10",
  info: "bg-secondary text-secondary-foreground ring-1 ring-primary/20",
  attention: "bg-attention-soft text-attention ring-1 ring-attention/30",
  success: "bg-success-soft text-success ring-1 ring-success/30",
};

/** Status pill: icon + Hebrew text + calm colour (never colour only, never red). */
export function ClaimStatusBadge({
  status,
  className,
  label,
}: {
  status: ClaimStatus;
  className?: string;
  /** Override the default label. */
  label?: string;
}) {
  const meta = claimStatusMeta[status];
  const Icon = meta.icon;
  return (
    <span
      data-slot="claim-status-badge"
      data-status={status}
      className={cn(
        "inline-flex min-h-7 w-fit items-center gap-1.5 rounded-full px-3 py-0.5 text-sm font-medium whitespace-nowrap",
        toneClass[meta.tone],
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {label ?? meta.label}
    </span>
  );
}

type NextStepProps = {
  /** Custom step text. When omitted, `status` supplies the default. */
  children?: ReactNode;
  status?: ClaimStatus;
  prefix?: string;
  className?: string;
};

/** "הצעד הבא: …" - one calm line telling the person what to do (or that nothing is needed). */
export function NextStepHint({ children, status, prefix = "הצעד הבא:", className }: NextStepProps) {
  const text = children ?? (status ? claimStatusMeta[status].nextStep : null);
  if (!text) return null;
  return (
    <p
      data-slot="next-step-hint"
      className={cn("flex items-start gap-2 rounded-lg bg-accent px-3 py-2 text-base text-accent-foreground", className)}
    >
      <ArrowLeft className="mt-1 size-4 shrink-0 ltr:rotate-180" aria-hidden="true" />
      <span>
        <span className="font-medium">{prefix}</span> {text}
      </span>
    </p>
  );
}
