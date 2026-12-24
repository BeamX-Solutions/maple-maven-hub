import "server-only";
import { randomUUID } from "node:crypto";
import { supabaseService } from "./supabase/admin";

// Photos and receipts live in one private Supabase Storage bucket. Files are never public: the browser uploads
// to a one-time signed URL, and pages show them through signed URLs that expire.
export const ATTACHMENTS_BUCKET = "attachments";
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // matches the bucket's limit
export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export type UploadTicket = { ok: true; path: string; token: string } | { ok: false; error: string };

/** A one-time URL for the browser to upload one image under `prefix` (e.g. tasks/<id>/). */
export async function createUploadTicket(prefix: string, mimeType: string, sizeBytes: number): Promise<UploadTicket> {
  const ext = IMAGE_TYPES[mimeType];
  if (!ext) return { ok: false, error: "Only photos can be added (JPG, PNG, WebP or HEIC)." };
  if (sizeBytes <= 0 || sizeBytes > MAX_UPLOAD_BYTES) return { ok: false, error: "That photo is too large. The limit is 10 MB." };
  const sb = supabaseService();
  if (!sb) return { ok: false, error: "Photo uploads need the Supabase secret key in .env." };

  const path = `${prefix}${randomUUID()}.${ext}`;
  const { data, error } = await sb.storage.from(ATTACHMENTS_BUCKET).createSignedUploadUrl(path);
  if (error) {
    console.error("createSignedUploadUrl failed", error.message);
    return { ok: false, error: "Couldn't start the upload. Try again." };
  }
  return { ok: true, path: data.path, token: data.token };
}

/** The stored object's size and type, or null if nothing was uploaded at that path. */
export async function objectInfo(path: string): Promise<{ size: number; mimeType: string } | null> {
  const sb = supabaseService();
  if (!sb) return null;
  const slash = path.lastIndexOf("/");
  const { data, error } = await sb.storage
    .from(ATTACHMENTS_BUCKET)
    .list(path.slice(0, slash), { search: path.slice(slash + 1), limit: 1 });
  const file = data?.find((f) => f.name === path.slice(slash + 1));
  if (error || !file) return null;
  return { size: Number(file.metadata?.size ?? 0), mimeType: String(file.metadata?.mimetype ?? "") };
}

/** Signed URLs (valid for an hour) for showing private files, keyed by path. */
export async function signedUrls(paths: string[]): Promise<Map<string, string>> {
  const sb = supabaseService();
  if (!sb || paths.length === 0) return new Map();
  const { data, error } = await sb.storage.from(ATTACHMENTS_BUCKET).createSignedUrls(paths, 60 * 60);
  if (error) {
    console.error("createSignedUrls failed", error.message);
    return new Map();
  }
  return new Map(data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
}

export async function removeObjects(paths: string[]): Promise<void> {
  const sb = supabaseService();
  if (!sb || paths.length === 0) return;
  const { error } = await sb.storage.from(ATTACHMENTS_BUCKET).remove(paths);
  if (error) console.error("storage remove failed", error.message);
}

/** A private file's bytes, or null if it's missing or Storage isn't configured. */
export async function downloadObject(path: string): Promise<Uint8Array | null> {
  const sb = supabaseService();
  if (!sb) return null;
  const { data, error } = await sb.storage.from(ATTACHMENTS_BUCKET).download(path);
  if (error || !data) {
    console.error("storage download failed", path, error?.message);
    return null;
  }
  return new Uint8Array(await data.arrayBuffer());
}
