"use client";

import { FileUp, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FileDrop, FormField, formatFileSize, notify } from "@/components/shared";
import { FormDialog } from "@/components/features/receipts/form-dialog";
import { NativeSelect } from "@/components/features/receipts/inputs";
import { DOCUMENT_KIND_OPTIONS, type DocumentKindValue } from "@/components/features/receipts/labels";
import type { ActionResult } from "@/lib/action-result";
import { linkDocumentAction } from "@/server/actions/documents";
import type { UploadOutcome } from "@/server/actions/upload-core";

type Props = {
  /** Button text. */
  label?: string;
  defaultKind?: DocumentKindValue;
  /** Fixed link target (e.g. the approval or provider this button sits on). */
  entity?: { type: "provider" | "approval" | "claim" | "expense" | "payslip" | "inquiry"; id: string };
  /** When given (and no fixed entity) the person may link the file to a provider. */
  providers?: { id: string; name: string }[];
  variant?: "default" | "outline" | "ghost";
  size?: "default" | "lg" | "sm";
};

/** "העלאת מסמך": any file (approval, letter, form, payslip…) into the vault, optionally linked to an entity. */
export function DocumentUploadButton({ label = "העלאת מסמך", defaultKind = "other", entity, providers, variant = "default", size = "lg" }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<DocumentKindValue>(defaultKind);
  const [providerId, setProviderId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<{ expenseId: string } | null>(null);

  const reset = () => {
    setFile(null);
    setKind(defaultKind);
    setProviderId("");
    setError(null);
    setExisting(null);
  };

  async function submit(allowDuplicateFile = false) {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    setExisting(null);
    const target = entity ?? (providerId ? { type: "provider" as const, id: providerId } : null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("kind", kind);
      if (target) {
        fd.set("entityType", target.type);
        fd.set("entityId", target.id);
      }
      if (allowDuplicateFile) fd.set("allowDuplicateFile", "1");
      const res = await fetch("/documents/upload", { method: "POST", body: fd });
      let json: ActionResult<UploadOutcome> | null = null;
      try {
        json = (await res.json()) as ActionResult<UploadOutcome>;
      } catch {
        json = null;
      }
      if (!json && res.status === 413) return setError("הקובץ גדול מדי. אפשר לצלם שוב באיכות נמוכה יותר או לבחור קובץ קטן יותר.");
      if (!json && (res.status === 403 || res.status === 411)) return setError("לא הצלחנו להעלות את הקובץ. אפשר לרענן את העמוד ולנסות שוב.");
      if (!json || !json.ok) return setError(json && !json.ok ? json.error : "לא הצלחנו להעלות את הקובץ. אפשר לנסות שוב.");
      if (json.data.status === "duplicate") return setExisting({ expenseId: json.data.expenseId });
      if (json.data.status === "reused") {
        if (target) await linkDocumentAction({ id: json.data.document.id, entityType: target.type, entityId: target.id });
        notify.info("הקובץ הזה כבר היה בכספת, אז לא שמרנו אותו פעמיים.");
      } else {
        notify.saved("המסמך נשמר בכספת ✓");
      }
      setOpen(false);
      reset();
      router.refresh();
    } catch {
      setError("לא הצלחנו להעלות את הקובץ. בדקו את החיבור ואפשר לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => setOpen(true)}>
        <Upload aria-hidden="true" />
        {label}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) reset();
        }}
        title="העלאת מסמך"
        description="הקובץ נשמר מוצפן, ורק מי שיש לו גישה למשק הבית רואה אותו."
      >
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit(false);
          }}
        >
          {file ? (
            <div className="flex items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-border">
              <FileUp className="size-6 shrink-0 text-primary" aria-hidden="true" />
              <p className="min-w-0 flex-1 truncate text-base font-medium">
                {file.name} <span className="font-normal text-muted-foreground">· {formatFileSize(file.size)}</span>
              </p>
              <Button type="button" variant="ghost" onClick={() => setFile(null)}>
                החלפה
              </Button>
            </div>
          ) : (
            <FileDrop onFiles={(files) => files[0] && setFile(files[0])} />
          )}

          <FormField label="סוג המסמך">
            {(p) => (
              <NativeSelect {...p} value={kind} onChange={(e) => setKind(e.target.value as DocumentKindValue)}>
                {DOCUMENT_KIND_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FormField>

          {!entity && providers && providers.length > 0 ? (
            <FormField label="שיוך לספק" showOptional>
              {(p) => (
                <NativeSelect {...p} value={providerId} onChange={(e) => setProviderId(e.target.value)}>
                  <option value="">ללא שיוך</option>
                  {providers.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </FormField>
          ) : null}

          {existing ? (
            <div role="status" className="flex flex-col gap-2 rounded-xl surface-accent p-3 text-base text-accent-foreground">
              <p>הקובץ הזה כבר שמור כקבלה. אפשר לפתוח אותה, או להעלות אותו שוב בכל זאת.</p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link href={`/receipts/${existing.expenseId}`}>פתיחת הקבלה</Link>
                </Button>
                <Button type="button" variant="ghost" onClick={() => void submit(true)}>
                  להעלות בכל זאת
                </Button>
              </div>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base font-medium text-attention-soft-foreground">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button type="submit" size="lg" disabled={!file || busy} className="sm:min-w-40">
              {busy ? "מעלה…" : "העלאה"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                reset();
              }}
            >
              ביטול
            </Button>
          </div>
        </form>
      </FormDialog>
    </>
  );
}
