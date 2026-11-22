import { createHash } from "node:crypto";
import { env } from "@/env";
import { BlobStorage } from "./blob";
import { LocalEncryptedStorage } from "./local";
import type { StorageAdapter } from "./types";

export * from "./types";
export { sniffMime, validateUpload, sha256Hex } from "./mime";
export { LocalEncryptedStorage } from "./local";
export { BlobStorage } from "./blob";

let instance: StorageAdapter | undefined;

/**
 * Resolve the 32-byte key. Production REQUIRES FILE_ENCRYPTION_KEY (64 hex chars).
 * In dev/test a key is derived from BETTER_AUTH_SECRET so the app works out of the box;
 * files written that way become unreadable if the secret changes.
 */
export function resolveEncryptionKey(): Buffer {
  const hex = env.FILE_ENCRYPTION_KEY;
  if (hex) return Buffer.from(hex, "hex");
  if (process.env.NODE_ENV === "production") {
    throw new Error("FILE_ENCRYPTION_KEY is required in production (64 hex chars, e.g. `openssl rand -hex 32`)");
  }
  return createHash("sha256").update(`zchuyot-dev-file-key:${env.BETTER_AUTH_SECRET}`).digest();
}

export type StorageDriver = "local" | "blob";

type DriverInput = {
  STORAGE_DRIVER?: StorageDriver;
  BLOB_READ_WRITE_TOKEN?: string;
  NODE_ENV?: string;
  VERCEL?: string;
};

/**
 * Picks the storage backend. Pure, so it can be unit tested.
 *  - STORAGE_DRIVER set: that driver ("blob" requires BLOB_READ_WRITE_TOKEN).
 *  - otherwise BLOB_READ_WRITE_TOKEN set: "blob".
 *  - otherwise: "local" in dev/test; in production an explicit choice is required, so uploads are never written
 *    silently to an ephemeral disk.
 *  - On Vercel (VERCEL set) "local" is always refused: the filesystem there is read-only/ephemeral.
 */
export function resolveStorageDriver(v: DriverInput): StorageDriver {
  const driver: StorageDriver | undefined = v.STORAGE_DRIVER ?? (v.BLOB_READ_WRITE_TOKEN ? "blob" : undefined);
  if (driver === "blob") {
    if (!v.BLOB_READ_WRITE_TOKEN) {
      throw new Error("STORAGE_DRIVER=blob requires BLOB_READ_WRITE_TOKEN (connect a Vercel Blob store to the project). See docs/operations.md.");
    }
    return "blob";
  }
  if (v.VERCEL) {
    throw new Error(
      "File storage is not configured for Vercel: set BLOB_READ_WRITE_TOKEN (connect a Vercel Blob store). Local disk storage is not persistent on Vercel. See docs/operations.md.",
    );
  }
  if (driver === "local") return "local";
  if (v.NODE_ENV === "production") {
    throw new Error(
      "File storage is not configured: set BLOB_READ_WRITE_TOKEN (Vercel Blob) or STORAGE_DRIVER=local (persistent disk, e.g. the Docker volume). See docs/operations.md.",
    );
  }
  return "local";
}

export function getStorage(): StorageAdapter {
  if (instance) return instance;
  const driver = resolveStorageDriver({
    STORAGE_DRIVER: env.STORAGE_DRIVER,
    BLOB_READ_WRITE_TOKEN: env.BLOB_READ_WRITE_TOKEN,
    NODE_ENV: process.env.NODE_ENV,
    VERCEL: process.env.VERCEL,
  });
  const key = resolveEncryptionKey();
  instance = driver === "blob" ? new BlobStorage({ key, token: env.BLOB_READ_WRITE_TOKEN }) : new LocalEncryptedStorage({ key });
  return instance;
}
