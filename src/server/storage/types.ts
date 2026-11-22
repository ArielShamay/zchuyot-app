export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const ALLOWED_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
] as const;
export type AllowedMime = (typeof ALLOWED_MIMES)[number];

export type PutInput = {
  bytes: Uint8Array;
  /** Client-declared mime. Never trusted; only used to produce a clearer error. */
  declaredMime?: string;
};

export type StoredObject = {
  /** Opaque random id (32 hex chars). Contains no user data. Store it in documents.storage_key. */
  key: string;
  /** Mime detected from magic bytes. */
  mime: AllowedMime;
  size: number;
  /** Hex sha256 of the PLAINTEXT, for dedupe. */
  sha256: string;
};

export class StorageError extends Error {
  constructor(
    public readonly code:
      | "too_large"
      | "empty"
      | "unsupported_type"
      | "mime_mismatch"
      | "not_found"
      | "corrupt"
      | "bad_key",
    message: string,
  ) {
    super(message);
    this.name = "StorageError";
  }
}

export interface StorageAdapter {
  put(input: PutInput): Promise<StoredObject>;
  /** Returns the decrypted bytes. Throws StorageError("not_found" | "corrupt"). */
  get(key: string): Promise<Buffer>;
  /** Idempotent: deleting a missing key is not an error. */
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
