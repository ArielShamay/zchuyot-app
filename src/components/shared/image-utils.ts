/** Client-side image helpers (browser only, except computeScaledSize which is pure). */

/** Fits (w,h) inside a maxDimension box, never upscaling, keeping the aspect ratio. */
export function computeScaledSize(width: number, height: number, maxDimension: number) {
  const longest = Math.max(width, height);
  if (longest <= maxDimension) return { width, height, scaled: false };
  const ratio = maxDimension / longest;
  return { width: Math.round(width * ratio), height: Math.round(height * ratio), scaled: true };
}

export type DownscaleOptions = {
  maxDimension?: number;
  /** JPEG quality 0..1. */
  quality?: number;
};

/**
 * Downscales a photo to at most `maxDimension` px (default 2000) and re-encodes as JPEG (default quality 0.85),
 * so phone photos (5-12MB) upload quickly. Non-images and anything that fails to decode are returned untouched.
 * EXIF rotation is applied by the browser decoder.
 */
export async function downscaleImage(file: File, opts: DownscaleOptions = {}): Promise<File> {
  const { maxDimension = 2000, quality = 0.85 } = opts;
  if (!file.type.startsWith("image/") || typeof document === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height, scaled } = computeScaledSize(bitmap.width, bitmap.height, maxDimension);
    if (!scaled && file.size < 1_500_000 && file.type === "image/jpeg") {
      bitmap.close?.();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${name}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** True when `file` matches an `accept` string like "image/*,application/pdf,.heic". */
export function matchesAccept(file: { name: string; type: string }, accept: string): boolean {
  const rules = accept
    .split(",")
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  if (rules.length === 0) return true;
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return rules.some((r) =>
    r.startsWith(".") ? name.endsWith(r) : r.endsWith("/*") ? type.startsWith(r.slice(0, -1)) : type === r,
  );
}
