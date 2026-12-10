// Browser side of photo uploads (task photos, receipts): shrink, get a one-time ticket, upload straight to Storage.

import { supabaseBrowser } from "./supabase/browser";

const MAX_SIDE = 2000; // px: plenty for site photos and receipts, a fraction of the data on mobile networks

/** Shrink a phone photo to at most 2000 px as JPEG. Falls back to the original if the browser can't decode it. */
export async function shrinkImage(file: File): Promise<{ blob: Blob; type: string }> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.type === "image/jpeg" && file.size < 1_500_000) return { blob: file, type: file.type };
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ? { blob, type: "image/jpeg" } : { blob: file, type: file.type };
  } catch {
    return { blob: file, type: file.type }; // e.g. HEIC where the browser can't decode it: the bucket accepts it as is
  }
}

type Ticket = { ok: true; path: string; token: string } | { ok: false; error: string };

/** Shrinks and uploads one image. `getTicket` is a server action that checks permission and returns a signed upload URL. */
export async function uploadImage(
  file: File,
  getTicket: (meta: { mimeType: string; sizeBytes: number }) => Promise<Ticket>,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const { blob, type } = await shrinkImage(file);
  const ticket = await getTicket({ mimeType: type, sizeBytes: blob.size });
  if (!ticket.ok) return ticket;
  const { error } = await supabaseBrowser()
    .storage.from("attachments")
    .uploadToSignedUrl(ticket.path, ticket.token, blob, { contentType: type });
  if (error) return { ok: false, error: "The upload failed. Check your connection and try again." };
  return { ok: true, path: ticket.path };
}
