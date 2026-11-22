import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { sha256Hex, validateUpload } from "./mime";
import { StorageError, type PutInput, type StorageAdapter, type StoredObject } from "./types";

/**
 * On-disk format (all binary):
 *   magic "ZCHF"(4) | version(1) | iv(12) | authTag(16) | ciphertext
 * AAD = magic | version | key id, so a ciphertext can neither be downgraded nor renamed to another key.
 * Version 1 = AES-256-GCM. Bump the version byte to rotate algorithms; keep readers for old versions.
 */
const MAGIC = Buffer.from("ZCHF", "ascii");
const VERSION = 1;
const HEADER_LEN = 4 + 1 + 12 + 16;
const KEY_RE = /^[0-9a-f]{32}$/;

export type LocalStorageOptions = {
  /** Directory for ciphertext files. Default ./data/uploads */
  dir?: string;
  /** 32-byte AES key. */
  key: Buffer;
};

function aad(keyId: string): Buffer {
  return Buffer.concat([MAGIC, Buffer.from([VERSION]), Buffer.from(keyId, "ascii")]);
}

export class LocalEncryptedStorage implements StorageAdapter {
  private readonly dir: string;
  private readonly key: Buffer;

  constructor(opts: LocalStorageOptions) {
    if (opts.key.length !== 32) throw new Error("File encryption key must be 32 bytes");
    this.key = opts.key;
    this.dir = path.resolve(/*turbopackIgnore: true*/ opts.dir ?? path.join(process.cwd(), "data", "uploads"));
  }

  /** Sharded by the first two chars of the (random) id. Validates the id: no path traversal possible. */
  private pathFor(keyId: string): string {
    if (!KEY_RE.test(keyId)) throw new StorageError("bad_key", "מזהה קובץ לא תקין");
    return path.join(this.dir, keyId.slice(0, 2), `${keyId}.enc`);
  }

  async put(input: PutInput): Promise<StoredObject> {
    const mime = validateUpload(input.bytes, input.declaredMime);
    const keyId = randomBytes(16).toString("hex");
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(aad(keyId));
    const ct = Buffer.concat([cipher.update(input.bytes), cipher.final()]);
    const tag = cipher.getAuthTag();
    const file = this.pathFor(keyId);
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    // Write to a temp name then rename so readers never see a partial file.
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmp, Buffer.concat([MAGIC, Buffer.from([VERSION]), iv, tag, ct]), { flag: "wx" });
    await fs.promises.rename(tmp, file);
    return { key: keyId, mime, size: input.bytes.length, sha256: sha256Hex(input.bytes) };
  }

  async get(keyId: string): Promise<Buffer> {
    const file = this.pathFor(keyId);
    let raw: Buffer;
    try {
      raw = await fs.promises.readFile(file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new StorageError("not_found", "הקובץ לא נמצא");
      throw e;
    }
    if (raw.length < HEADER_LEN || !raw.subarray(0, 4).equals(MAGIC) || raw[4] !== VERSION)
      throw new StorageError("corrupt", "הקובץ פגום");
    const iv = raw.subarray(5, 17);
    const tag = raw.subarray(17, 33);
    const ct = raw.subarray(33);
    try {
      const d = createDecipheriv("aes-256-gcm", this.key, iv);
      d.setAAD(aad(keyId));
      d.setAuthTag(tag);
      return Buffer.concat([d.update(ct), d.final()]);
    } catch {
      throw new StorageError("corrupt", "הקובץ פגום או שונה");
    }
  }

  async delete(keyId: string): Promise<void> {
    // fs.promises.unlink per file: fs.rmSync is unreliable on the Hebrew project path under Node 24.
    try {
      await fs.promises.unlink(this.pathFor(keyId));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }

  async exists(keyId: string): Promise<boolean> {
    try {
      await fs.promises.access(this.pathFor(keyId));
      return true;
    } catch {
      return false;
    }
  }
}
