import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalEncryptedStorage } from "./local";
import { sniffMime, validateUpload } from "./mime";
import { MAX_FILE_BYTES, StorageError } from "./types";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(200)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(50)]);
const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF");
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBPVP8 "), randomBytes(20)]);
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), randomBytes(20)]);

async function wipe(dir: string) {
  // unlink per file (fs.rmSync is unreliable on the Hebrew project path under Node 24)
  for (const entry of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) await wipe(p);
    else await fs.promises.unlink(p);
  }
  await fs.promises.rmdir(dir).catch(() => {});
}

describe("sniffMime", () => {
  it("detects allowed types from magic bytes", () => {
    expect(sniffMime(JPEG)).toBe("image/jpeg");
    expect(sniffMime(PNG)).toBe("image/png");
    expect(sniffMime(WEBP)).toBe("image/webp");
    expect(sniffMime(HEIC)).toBe("image/heic");
    expect(sniffMime(PDF)).toBe("application/pdf");
  });
  it("rejects executables, html and text", () => {
    expect(sniffMime(Buffer.from("MZ\x90\x00"))).toBeNull();
    expect(sniffMime(Buffer.from("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffMime(Buffer.from("hello"))).toBeNull();
  });
});

describe("validateUpload", () => {
  it("trusts content over the declared mime", () => {
    expect(validateUpload(PNG, "application/octet-stream")).toBe("image/png");
    expect(validateUpload(JPEG, "image/jpg")).toBe("image/jpeg");
  });
  it("rejects a declared allowed type that contradicts the content", () => {
    expect(() => validateUpload(PNG, "application/pdf")).toThrow(StorageError);
  });
  it("rejects empty, oversized and unsupported files", () => {
    expect(() => validateUpload(Buffer.alloc(0))).toThrow(/ריק/);
    expect(() => validateUpload(Buffer.concat([JPEG, Buffer.alloc(MAX_FILE_BYTES)]))).toThrow(/גדול/);
    expect(() => validateUpload(Buffer.from("MZ......"), "image/png")).toThrow(/לא נתמך/);
  });
});

describe("LocalEncryptedStorage", () => {
  let dir: string;
  let store: LocalEncryptedStorage;
  beforeEach(async () => {
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "zch-storage-"));
    store = new LocalEncryptedStorage({ dir, key: randomBytes(32) });
  });
  afterEach(() => wipe(dir));

  it("round-trips and does not store plaintext", async () => {
    const r = await store.put({ bytes: PDF, declaredMime: "application/pdf" });
    expect(r.mime).toBe("application/pdf");
    expect(r.key).toMatch(/^[0-9a-f]{32}$/);
    expect(r.sha256).toHaveLength(64);
    expect((await store.get(r.key)).equals(PDF)).toBe(true);
    const onDisk = await fs.promises.readFile(path.join(dir, r.key.slice(0, 2), `${r.key}.enc`));
    expect(onDisk.includes(Buffer.from("%PDF-"))).toBe(false);
    expect(await store.exists(r.key)).toBe(true);
  });

  it("uses a fresh IV per file and gives equal hashes for equal content", async () => {
    const a = await store.put({ bytes: JPEG });
    const b = await store.put({ bytes: JPEG });
    expect(a.key).not.toBe(b.key);
    expect(a.sha256).toBe(b.sha256);
    const ra = await fs.promises.readFile(path.join(dir, a.key.slice(0, 2), `${a.key}.enc`));
    const rb = await fs.promises.readFile(path.join(dir, b.key.slice(0, 2), `${b.key}.enc`));
    expect(ra.subarray(5, 17).equals(rb.subarray(5, 17))).toBe(false);
  });

  it("detects tampering with ciphertext, tag and header", async () => {
    const r = await store.put({ bytes: PNG });
    const file = path.join(dir, r.key.slice(0, 2), `${r.key}.enc`);
    const original = await fs.promises.readFile(file);
    for (const offset of [original.length - 1, 20, 8]) {
      const t = Buffer.from(original);
      t[offset] = t[offset]! ^ 0x01;
      await fs.promises.writeFile(file, t);
      await expect(store.get(r.key)).rejects.toMatchObject({ code: "corrupt" });
    }
  });

  it("refuses a ciphertext renamed to another key id (AAD binding)", async () => {
    const r = await store.put({ bytes: PNG });
    const other = randomBytes(16).toString("hex");
    const dst = path.join(dir, other.slice(0, 2), `${other}.enc`);
    await fs.promises.mkdir(path.dirname(dst), { recursive: true });
    await fs.promises.copyFile(path.join(dir, r.key.slice(0, 2), `${r.key}.enc`), dst);
    await expect(store.get(other)).rejects.toMatchObject({ code: "corrupt" });
  });

  it("cannot be read with a different key", async () => {
    const r = await store.put({ bytes: PNG });
    const other = new LocalEncryptedStorage({ dir, key: randomBytes(32) });
    await expect(other.get(r.key)).rejects.toMatchObject({ code: "corrupt" });
  });

  it("rejects path-traversal ids and missing files", async () => {
    await expect(store.get("../../etc/passwd")).rejects.toMatchObject({ code: "bad_key" });
    await expect(store.get(randomBytes(16).toString("hex"))).rejects.toMatchObject({ code: "not_found" });
    expect(await store.exists("../x")).toBe(false);
  });

  it("deletes idempotently", async () => {
    const r = await store.put({ bytes: WEBP });
    await store.delete(r.key);
    expect(await store.exists(r.key)).toBe(false);
    await expect(store.delete(r.key)).resolves.toBeUndefined();
  });

  it("rejects bad uploads before writing anything", async () => {
    await expect(store.put({ bytes: Buffer.from("not a file") })).rejects.toMatchObject({ code: "unsupported_type" });
    expect(await fs.promises.readdir(dir)).toEqual([]);
  });
});
