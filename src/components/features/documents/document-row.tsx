"use client";

import { Download, Eye, FileImage, FileText, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog, formatDate, formatFileSize, notify } from "@/components/shared";
import { documentKindLabel } from "@/components/features/receipts/labels";
import { deleteDocumentAction } from "@/server/actions/documents";

export type DocumentItem = {
  id: string;
  kind: string;
  mime: string;
  size: number;
  name: string | null;
  /** ISO date of the upload. */
  createdAt: string;
  /** Where it is attached, resolved on the server. */
  link: { label: string; href: string | null } | null;
};

/** One vault row: icon, name, kind, date, size, link + preview / download / delete. */
export function DocumentRow({ doc, canWrite, trailing }: { doc: DocumentItem; canWrite: boolean; trailing?: ReactNode }) {
  const router = useRouter();
  const [preview, setPreview] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isImage = doc.mime.startsWith("image/");
  const Icon = isImage ? FileImage : FileText;
  const title = doc.name ?? `${documentKindLabel(doc.kind)} ללא שם`;

  return (
    <li data-slot="document-row" className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl surface-accent text-primary">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">
            {documentKindLabel(doc.kind)} · {formatDate(doc.createdAt)} · {formatFileSize(doc.size)}
          </p>
          {doc.link ? (
            <p className="text-sm">
              {doc.link.href ? (
                <Link href={doc.link.href} className="font-medium text-primary underline underline-offset-4">
                  {doc.link.label}
                </Link>
              ) : (
                <span className="text-muted-foreground">{doc.link.label}</span>
              )}
            </p>
          ) : null}
        </div>
        {trailing}
      </div>
      <div className="flex flex-wrap gap-2">
        {isImage ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setPreview(true)} aria-label={`תצוגה מקדימה: ${title}`}>
            <Eye aria-hidden="true" />
            תצוגה
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm">
            <a href={`/api/files/${doc.id}`} target="_blank" rel="noreferrer" aria-label={`פתיחה בלשונית חדשה: ${title}`}>
              <Eye aria-hidden="true" />
              פתיחה
            </a>
          </Button>
        )}
        <Button asChild variant="outline" size="sm">
          <a href={`/api/files/${doc.id}?download=1`} aria-label={`הורדה: ${title}`}>
            <Download aria-hidden="true" />
            הורדה
          </a>
        </Button>
        {canWrite ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setDeleting(true)} aria-label={`מחיקה: ${title}`}>
            <Trash2 aria-hidden="true" />
            מחיקה
          </Button>
        ) : null}
      </div>

      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-h-[92dvh] gap-3 overflow-y-auto p-4 sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-brand-ink">{title}</DialogTitle>
            <DialogDescription>{documentKindLabel(doc.kind)}</DialogDescription>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin file route */}
          <img src={`/api/files/${doc.id}`} alt={title} className="max-h-[70dvh] w-full rounded-lg bg-muted object-contain" />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        destructive
        title="למחוק את המסמך?"
        description={
          doc.link?.href?.startsWith("/receipts/")
            ? "המסמך יימחק מהכספת, והקבלה תישאר בלי הקובץ שלה. אי אפשר לבטל את הפעולה."
            : "המסמך יימחק מהכספת. אי אפשר לבטל את הפעולה."
        }
        confirmLabel="מחיקה"
        onConfirm={async () => {
          const res = await deleteDocumentAction({ id: doc.id });
          if (res.ok) {
            notify.success("המסמך נמחק");
            router.refresh();
          } else notify.error(res.error);
        }}
      />
    </li>
  );
}
