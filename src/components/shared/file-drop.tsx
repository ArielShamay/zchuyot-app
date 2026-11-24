"use client";

import { Camera, FileUp, RotateCcw } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { downscaleImage, formatFileSize, matchesAccept } from "./image-utils";

type FileDropProps = {
  /** Called with the accepted files (images are downscaled when `downscale` is true). */
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  maxSizeMB?: number;
  downscale?: boolean;
  disabled?: boolean;
  title?: string;
  hint?: string;
  id?: string;
  "aria-describedby"?: string;
  className?: string;
};

/**
 * "בחירת קובץ" area: tap to browse, or drag files in (desktop). Images and PDFs by default.
 * Keyboard: the hidden native input receives focus, Enter/Space open the picker.
 * Rejected files produce a calm message; accepted ones go to `onFiles`.
 */
export function FileDrop({
  onFiles,
  accept = "image/*,application/pdf",
  multiple = false,
  maxSizeMB = 15,
  downscale = true,
  disabled,
  title = "בחירת קובץ",
  hint = "תמונה או PDF, עד 15MB. אפשר גם לגרור לכאן.",
  id,
  className,
  ...aria
}: FileDropProps) {
  const autoId = useId().replace(/:/g, "");
  const inputId = id ?? `fd${autoId}`;
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handle(list: FileList | File[] | null) {
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    const ok: File[] = [];
    const problems: string[] = [];
    for (const f of files) {
      if (!matchesAccept(f, accept)) problems.push(`"${f.name}" - סוג הקובץ לא נתמך`);
      else if (f.size > maxSizeMB * 1024 * 1024)
        problems.push(`"${f.name}" - גדול מדי (${formatFileSize(f.size)}, עד ${maxSizeMB}MB)`);
      else ok.push(f);
    }
    setMessage(problems.length ? `לא הצלחנו להוסיף: ${problems.join("; ")}` : null);
    if (ok.length === 0) return;
    setBusy(true);
    try {
      const processed = downscale ? await Promise.all(ok.map((f) => downscaleImage(f))) : ok;
      onFiles(multiple ? processed : processed.slice(0, 1));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("flex flex-col gap-2", className)} data-slot="file-drop">
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) void handle(e.dataTransfer.files);
        }}
        className={cn(
          "flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-card px-4 py-6 text-center transition-colors",
          "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
          dragging && "border-primary surface-accent",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <FileUp className="size-8 text-primary" aria-hidden="true" />
        <span className="text-lg font-medium">{busy ? "מעבד את הקובץ…" : title}</span>
        <span className="text-sm text-muted-foreground">{hint}</span>
        <input
          id={inputId}
          type="file"
          className="sr-only"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          aria-describedby={aria["aria-describedby"]}
          onChange={(e) => {
            void handle(e.target.files);
            e.target.value = ""; // allow re-picking the same file
          }}
        />
      </label>
      {message ? (
        <p role="status" className="text-sm font-medium text-attention">
          {message}
        </p>
      ) : null}
    </div>
  );
}

type CameraCaptureProps = {
  /** Called with the (downscaled) photo. */
  onCapture: (file: File) => void;
  onClear?: () => void;
  maxDimension?: number;
  quality?: number;
  label?: string;
  retakeLabel?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
};

/**
 * Opens the phone camera (input capture="environment"), shows a preview, and downscales the photo client-side.
 * On desktop the same control opens a file picker.
 */
export function CameraCapture({
  onCapture,
  onClear,
  maxDimension = 2000,
  quality = 0.85,
  label = "צילום קבלה",
  retakeLabel = "צילום מחדש",
  id,
  disabled,
  className,
}: CameraCaptureProps) {
  const autoId = useId().replace(/:/g, "");
  const inputId = id ?? `cc${autoId}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ url: string; name: string; size: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const url = preview?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [preview?.url]);

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const out = await downscaleImage(file, { maxDimension, quality });
      setPreview({ url: URL.createObjectURL(out), name: out.name, size: out.size });
      onCapture(out);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("flex flex-col gap-3", className)} data-slot="camera-capture">
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void handle(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {preview ? (
        <figure className="flex flex-col gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
          <img
            src={preview.url}
            alt="תצוגה מקדימה של התמונה שצולמה"
            className="max-h-80 w-full rounded-xl bg-muted object-contain"
          />
          <figcaption className="text-sm text-muted-foreground">
            {preview.name} · {formatFileSize(preview.size)}
          </figcaption>
        </figure>
      ) : null}
      <Button
        type="button"
        size="lg"
        variant={preview ? "outline" : "default"}
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
      >
        {preview ? <RotateCcw aria-hidden="true" /> : <Camera aria-hidden="true" />}
        {busy ? "מעבד את התמונה…" : preview ? retakeLabel : label}
      </Button>
      {preview && onClear ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setPreview(null);
            onClear();
          }}
        >
          הסרת התמונה
        </Button>
      ) : null}
    </div>
  );
}
