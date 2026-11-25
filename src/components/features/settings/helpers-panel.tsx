"use client";

import { Link2, Mail, MessageCircle, UserMinus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog, FormField, notify, PageSection } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { APP_NAME } from "@/config/app";
import { CopyButton } from "@/components/features/claims/copy-button";
import { changeMemberRoleAction, inviteHelperAction, removeMemberAction, revokeInvitationAction } from "@/server/actions/helpers";

export type MemberView = { membershipId: string; userId: string; name: string; email: string; role: "owner" | "helper_edit" | "helper_view"; isMe: boolean };
export type InvitationView = { id: string; email: string; role: "helper_edit" | "helper_view"; expiresLabel: string };

export const ROLE_LABEL = { owner: "בעלים", helper_edit: "יכול לערוך", helper_view: "צפייה בלבד" } as const;
const ROLE_HINT = {
  owner: "רואה ועורך הכל, ומנהל את המלווים.",
  helper_edit: "רואה ומוסיף קבלות ובקשות, אבל לא מנהל מלווים.",
  helper_view: "רואה הכל, בלי לשנות דבר.",
} as const;

const selectClass =
  "h-12 w-full rounded-lg border border-input bg-background px-3 text-base focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring";

function InviteForm({ linkOnly }: { linkOnly: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"helper_edit" | "helper_view">("helper_view");
  const [error, setError] = useState<string | undefined>();
  const [fallbackLink, setFallbackLink] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    setFallbackLink(null);
    start(async () => {
      const res = await inviteHelperAction({ email, role });
      if (!res.ok) return setError(res.error);
      setEmail("");
      if (res.data.emailSent) notify.saved("שלחנו הזמנה במייל ✓");
      else if (linkOnly) {
        notify.saved("קישור ההזמנה מוכן ✓");
        setFallbackLink(res.data.link ?? null);
      } else {
        notify.attention("ההזמנה נוצרה, אבל לא הצלחנו לשלוח מייל. אפשר להעביר את הקישור בעצמך.");
        setFallbackLink(res.data.link ?? null);
      }
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-[12px] bg-card p-4 ring-1 ring-border" aria-label="הזמנת מלווה">
      <FormField label="כתובת מייל של המלווה" error={error} required>
        {(p) => <Input {...p} type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12" dir="ltr" />}
      </FormField>
      <FormField label="הרשאה" description={ROLE_HINT[role]}>
        {(p) => (
          <select {...p} value={role} onChange={(e) => setRole(e.target.value as typeof role)} className={selectClass}>
            <option value="helper_view">{ROLE_LABEL.helper_view}</option>
            <option value="helper_edit">{ROLE_LABEL.helper_edit}</option>
          </select>
        )}
      </FormField>
      <p className="text-sm text-muted-foreground">
        {linkOnly
          ? "ניצור קישור הזמנה, ואתם שולחים אותו למלווה (למשל בוואטסאפ). כדי להצטרף הוא נכנס עם חשבון Google של אותה כתובת מייל. הקישור תקף 7 ימים."
          : "המלווה יקבל מייל עם קישור. כדי להצטרף הוא צריך להיכנס (או להירשם) עם אותה כתובת מייל. הקישור תקף 7 ימים."}
      </p>
      <Button type="submit" size="lg" disabled={pending || email.trim() === ""} className="w-fit">
        {linkOnly ? <Link2 aria-hidden="true" /> : <Mail aria-hidden="true" />}
        {linkOnly ? "יצירת קישור הזמנה" : "שליחת הזמנה"}
      </Button>
      {fallbackLink ? (
        <div className="flex flex-col gap-3 rounded-lg bg-secondary p-3" data-testid="invite-link-box">
          <p className="break-all text-sm" dir="ltr" data-testid="invite-fallback-link">
            {fallbackLink}
          </p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={fallbackLink} label="העתקת הקישור" />
            <Button asChild variant="outline">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`הזמנה להצטרף כמלווה במערכת "${APP_NAME}": ${fallbackLink}`)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle aria-hidden="true" />
                שליחה בוואטסאפ
              </a>
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">הקישור מוצג רק עכשיו. אם הוא אבד, אפשר לבטל את ההזמנה וליצור חדשה.</p>
        </div>
      ) : null}
    </form>
  );
}

function MemberRow({ m, canManage }: { m: MemberView; canManage: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);

  function changeRole(role: MemberView["role"]) {
    start(async () => {
      const res = await changeMemberRoleAction({ membershipId: m.membershipId, role });
      if (res.ok) notify.saved("ההרשאה עודכנה ✓");
      else notify.error(res.error);
      router.refresh();
    });
  }

  async function remove() {
    const res = await removeMemberAction(m.membershipId);
    if (res.ok) {
      notify.saved(m.isMe ? "יצאת ממשק הבית ✓" : "המלווה הוסר ✓");
      router.refresh();
      if (m.isMe) router.push("/");
    } else notify.error(res.error);
  }

  return (
    <li className="flex flex-col gap-3 p-4" data-testid="member-row">
      <div>
        <p className="text-base font-semibold">
          {m.name}
          {m.isMe ? <span className="text-muted-foreground"> (את/ה)</span> : null}
        </p>
        <p className="text-sm text-muted-foreground" dir="ltr" style={{ textAlign: "start" }}>
          {m.email}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canManage ? (
          <select
            aria-label={`הרשאה של ${m.name}`}
            value={m.role}
            disabled={pending}
            onChange={(e) => changeRole(e.target.value as MemberView["role"])}
            className={`${selectClass} max-w-48`}
          >
            <option value="owner">{ROLE_LABEL.owner}</option>
            <option value="helper_edit">{ROLE_LABEL.helper_edit}</option>
            <option value="helper_view">{ROLE_LABEL.helper_view}</option>
          </select>
        ) : (
          <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">{ROLE_LABEL[m.role]}</span>
        )}
        {canManage || m.isMe ? (
          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            destructive
            title={m.isMe ? "לצאת ממשק הבית?" : `להסיר את ${m.name}?`}
            description={m.isMe ? "לא תראו יותר את הנתונים של משק הבית הזה. אפשר להזמין אתכם שוב." : "המלווה לא יראה יותר את הנתונים. אפשר להזמין אותו שוב בכל זמן."}
            confirmLabel={m.isMe ? "יציאה" : "הסרה"}
            onConfirm={remove}
            trigger={
              <Button variant="ghost" disabled={pending}>
                <UserMinus aria-hidden="true" />
                {m.isMe ? "יציאה ממשק הבית" : "הסרה"}
              </Button>
            }
          />
        ) : null}
      </div>
    </li>
  );
}

function InvitationRow({ inv }: { inv: InvitationView }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <li className="flex items-center justify-between gap-3 p-4" data-testid="invitation-row">
      <div className="min-w-0">
        <p className="truncate text-base font-medium" dir="ltr" style={{ textAlign: "start" }}>
          {inv.email}
        </p>
        <p className="text-sm text-muted-foreground">
          {ROLE_LABEL[inv.role]} · ממתינה לאישור · תקפה עד {inv.expiresLabel}
        </p>
      </div>
      <Button
        variant="ghost"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await revokeInvitationAction(inv.id);
            if (res.ok) notify.saved("ההזמנה בוטלה ✓");
            else notify.error(res.error);
            router.refresh();
          })
        }
      >
        <X aria-hidden="true" />
        ביטול הזמנה
      </Button>
    </li>
  );
}

export function HelpersPanel({
  members,
  invitations,
  isOwner,
  inviteLockedMessage,
  inviteLinkOnly = false,
}: {
  members: MemberView[];
  invitations: InvitationView[];
  isOwner: boolean;
  /** Set for the shared demo account: no invitations (the server refuses them too). */
  inviteLockedMessage?: string;
  /** No e-mail: the invite is a link the owner shares (Google-only mode / no SMTP). */
  inviteLinkOnly?: boolean;
}) {
  return (
    <div className="flex flex-col">
      <PageSection title="מי רואה את הנתונים" description="כל מלווה רואה רק את משק הבית הזה, ואתם קובעים מה מותר לו לעשות.">
        <ul className="divide-y overflow-hidden rounded-[12px] bg-card ring-1 ring-border">
          {members.map((m) => (
            <MemberRow key={m.membershipId} m={m} canManage={isOwner} />
          ))}
        </ul>
      </PageSection>

      {isOwner && invitations.length > 0 ? (
        <PageSection title="הזמנות שממתינות">
          <ul className="divide-y overflow-hidden rounded-[12px] bg-card ring-1 ring-border">
            {invitations.map((i) => (
              <InvitationRow key={i.id} inv={i} />
            ))}
          </ul>
        </PageSection>
      ) : null}

      {isOwner ? (
        <PageSection title="הזמנת מלווה" description="בן/בת זוג, הורה או חבר שעוזר לכם עם הניירת.">
          {inviteLockedMessage ? <p className="text-base text-muted-foreground">{inviteLockedMessage}</p> : <InviteForm linkOnly={inviteLinkOnly} />}
        </PageSection>
      ) : (
        <p className="text-base text-muted-foreground">רק בעלים של משק הבית יכולים להזמין מלווים.</p>
      )}
    </div>
  );
}
