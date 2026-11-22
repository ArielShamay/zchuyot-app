import { BlobNotFoundError, del, get, head, put } from "@vercel/blob";
import { assertKeyId, assertKeyLength, decryptObject, encryptObject, newKeyId } from "./crypto";
import { sha256Hex, validateUpload } from "./mime";
import { StorageError, type PutInput, type StorageAdapter, type StoredObject } from "./types";

export type BlobStorageOptions = {
  /** 32-byte AES key. Blob only ever receives ciphertext. */
  key: Buffer;
  /** Read-write token of the store. Default: BLOB_READ_WRITE_TOKEN (read by the SDK). */
  token?: string;
  /** Pathname prefix inside the store. Default "uploads". */
  prefix?: string;
};

/**
 * Vercel Blob backend. Objects are stored with `access: "private"` (every read needs the store token, so a leaked
 * pathname alone is useless) under `<prefix>/<id[0..2]>/<id>.enc`, where id is the random 128-bit storage key.
 * Bytes are encrypted with AES-256-GCM before upload (same format as LocalEncryptedStorage, see crypto.ts), so the
 * provider never sees plaintext. Blob URLs are never returned: callers only get the opaque key and files keep going
 * through the authenticated /api/files route.
 */
export class BlobStorage implements StorageAdapter {
  private readonly key: Buffer;
  private readonly token: string | undefined;
  private readonly prefix: string;

  constructor(opts: BlobStorageOptions) {
    assertKeyLength(opts.key);
    this.key = opts.key;
    this.token = opts.token;
    this.prefix = (opts.prefix ?? "uploads").replace(/^\/+|\/+$/g, "");
  }

  private pathFor(keyId: string): string {
    assertKeyId(keyId);
    return `${this.prefix}/${keyId.slice(0, 2)}/${keyId}.enc`;
  }

  private auth() {
    return this.token ? { token: this.token } : {};
  }

  async put(input: PutInput): Promise<StoredObject> {
    const mime = validateUpload(input.bytes, input.declaredMime);
    const keyId = newKeyId();
    await put(this.pathFor(keyId), encryptObject(this.key, keyId, input.bytes), {
      ...this.auth(),
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: "application/octet-stream",
    });
    return { key: keyId, mime, size: input.bytes.length, sha256: sha256Hex(input.bytes) };
  }

  async get(keyId: string): Promise<Buffer> {
    const pathname = this.pathFor(keyId);
    let res: Awaited<ReturnType<typeof get>>;
    try {
      res = await get(pathname, { ...this.auth(), access: "private" });
    } catch (e) {
      if (e instanceof BlobNotFoundError) throw new StorageError("not_found", "הקובץ לא נמצא");
      throw e;
    }
    if (!res || res.statusCode !== 200 || !res.stream) throw new StorageError("not_found", "הקובץ לא נמצא");
    const raw = Buffer.from(await new Response(res.stream).arrayBuffer());
    return decryptObject(this.key, keyId, raw);
  }

  async delete(keyId: string): Promise<void> {
    try {
      await del(this.pathFor(keyId), this.auth());
    } catch (e) {
      if (!(e instanceof BlobNotFoundError)) throw e;
    }
  }

  async exists(keyId: string): Promise<boolean> {
    let pathname: string;
    try {
      pathname = this.pathFor(keyId);
    } catch {
      return false;
    }
    try {
      await head(pathname, this.auth());
      return true;
    } catch (e) {
      if (e instanceof BlobNotFoundError) return false;
      throw e;
    }
  }
}
