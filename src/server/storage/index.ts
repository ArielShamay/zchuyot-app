import { createHash } from "node:crypto";
import { env } from "@/env";
import { LocalEncryptedStorage } from "./local";
import type { StorageAdapter } from "./types";

export * from "./types";
export { sniffMime, validateUpload, sha256Hex } from "./mime";
export { LocalEncryptedStorage } from "./local";
export { S3CompatibleStorage } from "./s3";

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

export function getStorage(): StorageAdapter {
  instance ??= new LocalEncryptedStorage({ key: resolveEncryptionKey() });
  return instance;
}
