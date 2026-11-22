import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { StorageError } from "./types";

/**
 * Shared ciphertext format for every storage backend (local disk, Vercel Blob):
 *   magic "ZCHF"(4) | version(1) | iv(12) | authTag(16) | ciphertext
 * AAD = magic | version | key id, so a ciphertext can neither be downgraded nor renamed to another key.
 * Version 1 = AES-256-GCM. Bump the version byte to rotate algorithms; keep readers for old versions.
 * Objects are portable between backends by plain copy.
 */
const MAGIC = Buffer.from("ZCHF", "ascii");
const VERSION = 1;
const HEADER_LEN = 4 + 1 + 12 + 16;

/** Storage keys are 32 random hex chars (16 bytes). Validated before any I/O: no path traversal possible. */
export const KEY_RE = /^[0-9a-f]{32}$/;

export function newKeyId(): string {
  return randomBytes(16).toString("hex");
}

export function assertKeyId(keyId: string): void {
  if (!KEY_RE.test(keyId)) throw new StorageError("bad_key", "מזהה קובץ לא תקין");
}

export function assertKeyLength(key: Buffer): void {
  if (key.length !== 32) throw new Error("File encryption key must be 32 bytes");
}

function aad(keyId: string): Buffer {
  return Buffer.concat([MAGIC, Buffer.from([VERSION]), Buffer.from(keyId, "ascii")]);
}

export function encryptObject(key: Buffer, keyId: string, plaintext: Uint8Array): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(keyId));
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, Buffer.from([VERSION]), iv, tag, ct]);
}

export function decryptObject(key: Buffer, keyId: string, raw: Buffer): Buffer {
  if (raw.length < HEADER_LEN || !raw.subarray(0, 4).equals(MAGIC) || raw[4] !== VERSION)
    throw new StorageError("corrupt", "הקובץ פגום");
  const iv = raw.subarray(5, 17);
  const tag = raw.subarray(17, 33);
  const ct = raw.subarray(33);
  try {
    const d = createDecipheriv("aes-256-gcm", key, iv);
    d.setAAD(aad(keyId));
    d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]);
  } catch {
    throw new StorageError("corrupt", "הקובץ פגום או שונה");
  }
}
