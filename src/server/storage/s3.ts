import type { PutInput, StorageAdapter, StoredObject } from "./types";

/**
 * S3-compatible adapter - STUB, intentionally not wired (no @aws-sdk dependency installed).
 *
 * To enable in production:
 *  1. Add a client (e.g. @aws-sdk/client-s3) with the lead's approval.
 *  2. put(): run validateUpload() + AES-256-GCM encryption exactly like LocalEncryptedStorage
 *     (client-side encryption keeps the key in our env; S3 only sees ciphertext), PutObject with key
 *     `${prefix}/${id.slice(0,2)}/${id}.enc`, no metadata containing user data.
 *  3. get(): GetObject -> same decrypt path. delete(): DeleteObject. exists(): HeadObject.
 *  4. Select it in `getStorage()` via a new STORAGE_DRIVER env (needs an env.ts change by the lead).
 * Keep the on-disk header format (see local.ts) so objects can be migrated by plain copy.
 */
export class S3CompatibleStorage implements StorageAdapter {
  constructor(public readonly config: { endpoint: string; bucket: string; region: string; prefix?: string }) {}
  put(_input: PutInput): Promise<StoredObject> {
    throw new Error("S3CompatibleStorage is not implemented");
  }
  get(_key: string): Promise<Buffer> {
    throw new Error("S3CompatibleStorage is not implemented");
  }
  delete(_key: string): Promise<void> {
    throw new Error("S3CompatibleStorage is not implemented");
  }
  exists(_key: string): Promise<boolean> {
    throw new Error("S3CompatibleStorage is not implemented");
  }
}
