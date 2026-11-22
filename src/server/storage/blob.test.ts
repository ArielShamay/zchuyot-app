import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory fake of the @vercel/blob SDK: records every call and stores exactly what would reach the provider.
const store = new Map<string, Buffer>();
const calls: { op: string; pathname: string; options: Record<string, unknown> }[] = [];

vi.mock("@vercel/blob", () => {
  class BlobError extends Error {}
  class BlobNotFoundError extends BlobError {}
  return {
    BlobError,
    BlobNotFoundError,
    put: vi.fn(async (pathname: string, body: Buffer, options: Record<string, unknown>) => {
      calls.push({ op: "put", pathname, options });
      if (store.has(pathname) && !options.allowOverwrite) throw new BlobError("exists");
      store.set(pathname, Buffer.from(body));
      return { url: `https://store.private.blob.vercel-storage.com/${pathname}`, pathname };
    }),
    get: vi.fn(async (pathname: string, options: Record<string, unknown>) => {
      calls.push({ op: "get", pathname, options });
      const b = store.get(pathname);
      if (!b) return null;
      return {
        statusCode: 200,
        stream: new Response(new Uint8Array(b)).body,
        headers: new Headers(),
        blob: { pathname, size: b.length },
      };
    }),
    head: vi.fn(async (pathname: string, options: Record<string, unknown>) => {
      calls.push({ op: "head", pathname, options });
      if (!store.has(pathname)) throw new BlobNotFoundError("not found");
      return { pathname, size: store.get(pathname)!.length };
    }),
    del: vi.fn(async (pathname: string, options: Record<string, unknown>) => {
      calls.push({ op: "del", pathname, options });
      store.delete(pathname);
    }),
  };
});

const { BlobStorage } = await import("./blob");
const { resolveStorageDriver } = await import("./index");

const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(50)]);

describe("BlobStorage", () => {
  let key: Buffer;
  let s: InstanceType<typeof BlobStorage>;
  beforeEach(() => {
    store.clear();
    calls.length = 0;
    key = randomBytes(32);
    s = new BlobStorage({ key, token: "vercel_blob_rw_test" });
  });

  it("uploads only ciphertext, privately, under an opaque pathname, and round-trips", async () => {
    const r = await s.put({ bytes: PDF, declaredMime: "application/pdf" });
    expect(r.key).toMatch(/^[0-9a-f]{32}$/);
    expect(r.mime).toBe("application/pdf");
    expect(r).not.toHaveProperty("url");
    const put = calls.find((c) => c.op === "put")!;
    expect(put.pathname).toBe(`uploads/${r.key.slice(0, 2)}/${r.key}.enc`);
    expect(put.options).toMatchObject({ access: "private", addRandomSuffix: false, allowOverwrite: false, token: "vercel_blob_rw_test" });
    const uploaded = store.get(put.pathname)!;
    expect(uploaded.includes(Buffer.from("%PDF-"))).toBe(false);
    expect(uploaded.subarray(0, 4).toString("ascii")).toBe("ZCHF");
    expect((await s.get(r.key)).equals(PDF)).toBe(true);
    expect(calls.find((c) => c.op === "get")!.options).toMatchObject({ access: "private" });
  });

  it("detects tampering and a wrong key", async () => {
    const r = await s.put({ bytes: PNG });
    const p = `uploads/${r.key.slice(0, 2)}/${r.key}.enc`;
    const other = new BlobStorage({ key: randomBytes(32), token: "t" });
    await expect(other.get(r.key)).rejects.toMatchObject({ code: "corrupt" });
    const t = Buffer.from(store.get(p)!);
    t[t.length - 1] = t[t.length - 1]! ^ 1;
    store.set(p, t);
    await expect(s.get(r.key)).rejects.toMatchObject({ code: "corrupt" });
  });

  it("maps missing blobs to not_found and rejects bad keys before any request", async () => {
    await expect(s.get(randomBytes(16).toString("hex"))).rejects.toMatchObject({ code: "not_found" });
    calls.length = 0;
    await expect(s.get("../../etc/passwd")).rejects.toMatchObject({ code: "bad_key" });
    expect(await s.exists("../x")).toBe(false);
    expect(calls).toEqual([]);
  });

  it("exists / delete (idempotent)", async () => {
    const r = await s.put({ bytes: PNG });
    expect(await s.exists(r.key)).toBe(true);
    await s.delete(r.key);
    expect(await s.exists(r.key)).toBe(false);
    await expect(s.delete(r.key)).resolves.toBeUndefined();
  });

  it("rejects bad uploads before uploading anything", async () => {
    await expect(s.put({ bytes: Buffer.from("not a file") })).rejects.toMatchObject({ code: "unsupported_type" });
    expect(calls).toEqual([]);
  });
});

describe("resolveStorageDriver", () => {
  it("uses Blob when a token is present", () => {
    expect(resolveStorageDriver({ BLOB_READ_WRITE_TOKEN: "t", NODE_ENV: "production", VERCEL: "1" })).toBe("blob");
    expect(resolveStorageDriver({ BLOB_READ_WRITE_TOKEN: "t", NODE_ENV: "development" })).toBe("blob");
  });
  it("honours an explicit STORAGE_DRIVER", () => {
    expect(resolveStorageDriver({ STORAGE_DRIVER: "local", BLOB_READ_WRITE_TOKEN: "t", NODE_ENV: "production" })).toBe("local");
    expect(() => resolveStorageDriver({ STORAGE_DRIVER: "blob", NODE_ENV: "development" })).toThrow(/BLOB_READ_WRITE_TOKEN/);
  });
  it("falls back to local only outside production", () => {
    expect(resolveStorageDriver({ NODE_ENV: "development" })).toBe("local");
    expect(resolveStorageDriver({ NODE_ENV: "test" })).toBe("local");
    expect(() => resolveStorageDriver({ NODE_ENV: "production" })).toThrow(/not configured/);
    expect(resolveStorageDriver({ NODE_ENV: "production", STORAGE_DRIVER: "local" })).toBe("local");
  });
  it("never uses the local disk on Vercel", () => {
    expect(() => resolveStorageDriver({ NODE_ENV: "production", VERCEL: "1" })).toThrow(/Vercel/);
    expect(() => resolveStorageDriver({ NODE_ENV: "production", VERCEL: "1", STORAGE_DRIVER: "local" })).toThrow(/Vercel/);
  });
});
