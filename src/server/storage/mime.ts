import { createHash } from "node:crypto";
import { ALLOWED_MIMES, MAX_FILE_BYTES, StorageError, type AllowedMime } from "./types";

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);

function ascii(b: Uint8Array, from: number, to: number): string {
  let s = "";
  for (let i = from; i < Math.min(to, b.length); i++) s += String.fromCharCode(b[i]!);
  return s;
}

/** Detect the real file type from magic bytes. Returns null for anything not on the allow-list. */
export function sniffMime(b: Uint8Array): AllowedMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    ascii(b, 1, 4) === "PNG" &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  )
    return "image/png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp" && HEIC_BRANDS.has(ascii(b, 8, 12))) return "image/heic";
  // PDF readers tolerate junk before the header; the spec allows it within the first 1024 bytes.
  if (ascii(b, 0, 1024).includes("%PDF-")) return "application/pdf";
  return null;
}

/** "image/jpg" and "image/heif" are common client spellings. */
function normalizeDeclared(m: string): string {
  const x = m.toLowerCase().split(";")[0]!.trim();
  if (x === "image/jpg" || x === "image/pjpeg") return "image/jpeg";
  if (x === "image/heif" || x === "image/heic-sequence") return "image/heic";
  return x;
}

export function validateUpload(bytes: Uint8Array, declaredMime?: string): AllowedMime {
  if (bytes.length === 0) throw new StorageError("empty", "הקובץ ריק");
  if (bytes.length > MAX_FILE_BYTES) throw new StorageError("too_large", "הקובץ גדול מדי (עד 20MB)");
  const mime = sniffMime(bytes);
  if (!mime || !(ALLOWED_MIMES as readonly string[]).includes(mime))
    throw new StorageError("unsupported_type", "סוג הקובץ לא נתמך. אפשר להעלות תמונה (JPG, PNG, WEBP, HEIC) או PDF");
  if (declaredMime) {
    const d = normalizeDeclared(declaredMime);
    // A declared type that is on the allow-list but contradicts the content is suspicious.
    // Generic/unknown declared types (application/octet-stream) are tolerated; content wins.
    if ((ALLOWED_MIMES as readonly string[]).includes(d) && d !== mime)
      throw new StorageError("mime_mismatch", "סוג הקובץ לא תואם לתוכן שלו");
  }
  return mime;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
