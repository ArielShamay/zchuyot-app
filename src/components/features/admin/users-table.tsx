"use client";

import { useAdminReadOnly } from "./read-only";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/shared/dialogs";
import { notify } from "@/components/shared/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { changeRoleAction, setBanAction } from "@/server/actions/admin";
import { ROLE_HE } from "./labels";
import { NativeSelect } from "./ui";

export type UserRowView = { id: string; name: string; email: string; role: string; banned: boolean; createdAt: string; householdCount: number };

function UserRow({ u, isSelf }: { u: UserRowView; isSelf: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const readOnly = useAdminReadOnly();
  const [role, setRole] = useState(u.role);

  const done = (res: { ok: boolean; error?: string }, msg: string) => {
    if (!res.ok) {
      notify.error(res.error);
      setRole(u.role);
    } else {
      notify.saved(msg);
      router.refresh();
    }
  };

  return (
    <tr className="border-b align-top last:border-0" data-testid="user-row">
      <td className="p-3">
        <div className="font-medium">
          {u.name} {isSelf ? <Badge variant="outline">אני</Badge> : null}
        </div>
        <bdi className="text-sm text-muted-foreground">{u.email}</bdi>
      </td>
      <td className="p-3">
        <label className="sr-only" htmlFor={`role-${u.id}`}>תפקיד של {u.name}</label>
        <NativeSelect
          id={`role-${u.id}`}
          value={role}
          disabled={readOnly || pending}
          className="w-40"
          onChange={(e) => {
            const next = e.target.value;
            setRole(next);
            start(async () => done(await changeRoleAction(u.id, next), "התפקיד עודכן."));
          }}
        >
          {Object.entries(ROLE_HE).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </NativeSelect>
      </td>
      <td className="p-3">{new Date(u.createdAt).toLocaleDateString("he-IL")}</td>
      <td className="p-3">{u.householdCount}</td>
      <td className="p-3">
        {u.banned ? <Badge className="surface-attention-soft text-attention-soft-foreground">חסום</Badge> : <Badge variant="outline">פעיל</Badge>}
      </td>
      <td className="p-3">
        {u.banned ? (
          <Button variant="outline" disabled={readOnly || pending} onClick={() => start(async () => done(await setBanAction(u.id, false), "החסימה הוסרה."))}>
            הסרת חסימה
          </Button>
        ) : (
          <ConfirmDialog
            title="לחסום את המשתמש?"
            description="המשתמש ינותק ולא יוכל להיכנס עד שתסירו את החסימה. הנתונים שלו נשמרים."
            confirmLabel="חסימה"
            onConfirm={async () => done(await setBanAction(u.id, true, "נחסם על ידי מנהל"), "המשתמש נחסם.")}
            trigger={<Button variant="outline" disabled={readOnly || pending || isSelf}>חסימה</Button>}
          />
        )}
      </td>
    </tr>
  );
}

export function UsersTable({ users, selfId }: { users: UserRowView[]; selfId: string }) {
  return (
    <div tabIndex={0} role="region" aria-label="טבלה, אפשר לגלול הצידה" className="relative overflow-x-auto rounded-[12px] bg-card ring-1 ring-border">
      <table className="w-full min-w-[48rem] text-start text-base">
        <caption className="sr-only">משתמשי המערכת</caption>
        <thead className="bg-muted text-[13px] text-muted-foreground">
          <tr>
            <th scope="col" className="p-3 text-start font-semibold">משתמש</th>
            <th scope="col" className="p-3 text-start font-semibold">תפקיד</th>
            <th scope="col" className="p-3 text-start font-semibold">נרשם</th>
            <th scope="col" className="p-3 text-start font-semibold">משקי בית</th>
            <th scope="col" className="p-3 text-start font-semibold">מצב</th>
            <th scope="col" className="p-3 text-start font-semibold"><span className="sr-only">פעולות</span></th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <UserRow key={u.id} u={u} isSelf={u.id === selfId} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
