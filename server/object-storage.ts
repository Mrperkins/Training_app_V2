/**
 * server/object-storage.ts
 *
 * Driver-pluggable object storage. Wired into the lab-report upload
 * path (`server/routes.ts` handleLabUpload) and ready for the rest of
 * the multer endpoints to adopt. Selected via env:
 *
 *   OBJECT_STORAGE_DRIVER = "data-url"   (default — base64 in DB, current behavior)
 *                         | "local"      (write under ./local-uploads, dev only)
 *                         | "gcs"        (Cloud Storage bucket, prod)
 *
 * Read-side helpers: `resolveReadUrl(url)` accepts the persisted URL
 * (data:, /uploads/..., or gs://bucket/key) and returns something the
 * browser can fetch — passing through data: and /uploads/ paths and
 * minting a short-lived signed URL for gs://. This lets stored rows
 * roundtrip through any driver without the read endpoint having to
 * know which one wrote them.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export type StorageDriver = "data-url" | "local" | "gcs";

export interface PutObjectInput {
  /** Logical key (e.g. "progress-photos/<userId>/<uuid>.jpg"). */
  key: string;
  body: Buffer;
  contentType: string;
}

export interface PutObjectResult {
  /** A URL safe to persist. data: for "data-url", `/uploads/...` for "local", `gs://bucket/key` for "gcs". */
  url: string;
  /** The driver that handled this write. Useful if a future column wants to record provenance for deletes. */
  driver: StorageDriver;
  /** The storage-specific identifier (gcs object name, local relative path, or "" for data-url). */
  key: string;
}

// Minimal structural types so this file compiles whether or not
// @google-cloud/storage is installed. The real SDK types are loaded
// lazily via dynamic import only when OBJECT_STORAGE_DRIVER=gcs.
interface GcsFile {
  save(body: Buffer, opts: { contentType: string; resumable: boolean; metadata?: Record<string, unknown> }): Promise<unknown>;
  getSignedUrl(opts: { action: "read"; expires: number }): Promise<[string]>;
  delete(opts?: { ignoreNotFound?: boolean }): Promise<unknown>;
}
interface GcsBucket { file(name: string): GcsFile; }
interface GcsStorage { bucket(name: string): GcsBucket; }

function activeDriver(): StorageDriver {
  const raw = (process.env.OBJECT_STORAGE_DRIVER || "data-url").toLowerCase();
  if (raw === "local" || raw === "gcs" || raw === "data-url") return raw;
  return "data-url";
}

export function getActiveStorageDriver(): StorageDriver {
  return activeDriver();
}

export function generateObjectKey(prefix: string, originalName: string): string {
  const ext = path.extname(originalName).toLowerCase().slice(0, 12) || "";
  const id = crypto.randomBytes(16).toString("hex");
  const safePrefix = prefix.replace(/[^a-zA-Z0-9/_-]/g, "").replace(/^\/+|\/+$/g, "");
  return `${safePrefix}/${id}${ext}`;
}

export async function putObject(input: PutObjectInput): Promise<PutObjectResult> {
  const driver = activeDriver();
  if (driver === "data-url") {
    const url = `data:${input.contentType};base64,${input.body.toString("base64")}`;
    return { url, driver, key: "" };
  }
  if (driver === "local") {
    const root = process.env.LOCAL_UPLOAD_DIR || "./local-uploads";
    const fullPath = path.join(root, input.key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, input.body);
    return { url: `/uploads/${input.key}`, driver, key: input.key };
  }
  const bucket = process.env.GCS_BUCKET;
  if (!bucket) throw new Error("OBJECT_STORAGE_DRIVER=gcs requires GCS_BUCKET to be set");
  const storage = await loadGcsStorage();
  await storage.bucket(bucket).file(input.key).save(input.body, {
    contentType: input.contentType,
    resumable: false,
    metadata: { cacheControl: "public, max-age=31536000, immutable" },
  });
  return { url: `gs://${bucket}/${input.key}`, driver, key: input.key };
}

export async function getSignedReadUrl(key: string, ttlSeconds = 3600): Promise<string> {
  const bucket = process.env.GCS_BUCKET;
  if (!bucket) throw new Error("getSignedReadUrl requires GCS_BUCKET");
  const storage = await loadGcsStorage();
  const [url] = await storage.bucket(bucket).file(key).getSignedUrl({
    action: "read",
    expires: Date.now() + ttlSeconds * 1000,
  });
  return url;
}

export async function deleteObject(driver: StorageDriver, key: string): Promise<void> {
  if (driver === "data-url" || !key) return;
  if (driver === "local") {
    const root = process.env.LOCAL_UPLOAD_DIR || "./local-uploads";
    await fs.rm(path.join(root, key), { force: true });
    return;
  }
  const bucket = process.env.GCS_BUCKET;
  if (!bucket) throw new Error("deleteObject(gcs) requires GCS_BUCKET");
  const storage = await loadGcsStorage();
  await storage.bucket(bucket).file(key).delete({ ignoreNotFound: true });
}

/**
 * Turn a persisted URL into something the browser can fetch.
 *   data:...        → returned as-is (current behavior)
 *   /uploads/...    → returned as-is (the local driver expects an
 *                     express.static mount at /uploads in production)
 *   gs://bucket/key → minted as a 1h signed URL via the GCS SDK
 *   anything else   → returned as-is
 */
export async function resolveReadUrl(url: string | null | undefined, ttlSeconds = 3600): Promise<string | null> {
  if (!url) return null;
  if (!url.startsWith("gs://")) return url;
  const without = url.slice("gs://".length);
  const slash = without.indexOf("/");
  if (slash <= 0) return url;
  const bucket = without.slice(0, slash);
  const key = without.slice(slash + 1);
  const storage = await loadGcsStorage();
  const [signed] = await storage.bucket(bucket).file(key).getSignedUrl({
    action: "read",
    expires: Date.now() + ttlSeconds * 1000,
  });
  return signed;
}

// Lazy + structurally-typed load of @google-cloud/storage so this module
// compiles in the dev/data-url install where the SDK isn't a dependency.
// Only the prod Cloud Run image (with OBJECT_STORAGE_DRIVER=gcs) needs
// to add `@google-cloud/storage` to package.json — when it's missing
// this throws a clear error instead of a cryptic MODULE_NOT_FOUND.
let cachedStorage: GcsStorage | null = null;
async function loadGcsStorage(): Promise<GcsStorage> {
  if (cachedStorage) return cachedStorage;
  // Use eval'd dynamic import so esbuild + tsc don't try to resolve the
  // module at build time. The string is a constant we control.
  const dynImport = (0, eval)("(s) => import(s)") as (s: string) => Promise<{ Storage?: new () => GcsStorage }>;
  let mod: { Storage?: new () => GcsStorage };
  try {
    mod = await dynImport("@google-cloud/storage");
  } catch (e) {
    throw new Error(
      "@google-cloud/storage is not installed. Add it to dependencies before enabling OBJECT_STORAGE_DRIVER=gcs. Underlying error: " +
        (e as Error).message,
    );
  }
  if (!mod.Storage) throw new Error("Storage export missing from @google-cloud/storage");
  cachedStorage = new mod.Storage();
  return cachedStorage;
}
