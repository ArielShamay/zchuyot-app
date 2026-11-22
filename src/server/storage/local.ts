import fs from "node:fs";
import path from "node:path";
import { assertKeyId, assertKeyLength, decryptObject, encryptObject, newKeyId } from "./crypto";
import { sha256Hex, validateUpload } from "./mime";
import { StorageError, type PutInput, type StorageAdapter, type StoredObject } from "./types";

/** On-disk format: see crypto.ts (AES-256-GCM, header bound to the key id via AAD). */

export type LocalStorageOptions = {
  /** Directory for ciphertext files. Default ./data/uploads */
  dir?: string;
  /** 32-byte AES key. */
  key: Buffer;
};

export class LocalEncryptedStorage implements StorageAdapter {
  private readonly dir: string;
  private readonly key: Buffer;

  constructor(opts: LocalStorageOptions) {
    assertKeyLength(opts.key);
    this.key = opts.key;
    this.dir = path.resolve(/*turbopackIgnore: true*/ opts.dir ?? path.join(process.cwd(), "data", "uploads"));
  }

  /** Sharded by the first two chars of the (random) id. Validates the id: no path traversal possible. */
  private pathFor(keyId: string): string {
    assertKeyId(keyId);
    return path.join(this.dir, keyId.slice(0, 2), `${keyId}.enc`);
  }

  async put(input: PutInput): Promise<StoredObject> {
    const mime = validateUpload(input.bytes, input.declaredMime);
    const keyId = newKeyId();
    const file = this.pathFor(keyId);
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    // Write to a temp name then rename so readers never see a partial file.
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmp, encryptObject(this.key, keyId, input.bytes), { flag: "wx" });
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
    return decryptObject(this.key, keyId, raw);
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
