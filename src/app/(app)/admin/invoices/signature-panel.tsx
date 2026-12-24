"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertIcon } from "@/components/icons";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { removeSignature, saveSignature, signatureUploadTicket } from "./actions";

const MAX_SIDE = 900; // px: sharp at the printed size (about 170 × 46 pt) with room to spare

/** Any photo or scan of the signature → a PNG at most 900 px, keeping a transparent background if it has one. */
async function toPng(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("encode failed");
  return blob;
}

export function SignaturePanel({ url, storageReady }: { url: string | null; storageReady: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, startRemove] = useTransition();

  async function upload(file: File) {
    setError(null);
    setBusy(true);
    try {
      let png: Blob;
      try {
        png = await toPng(file);
      } catch {
        setError("That file couldn't be read. Use a JPG or PNG photo or scan of the signature.");
        return;
      }
      const ticket = await signatureUploadTicket({ mimeType: "image/png", sizeBytes: png.size });
      if (!ticket.ok) {
        setError(ticket.error);
        return;
      }
      const { error: upErr } = await supabaseBrowser()
        .storage.from("attachments")
        .uploadToSignedUrl(ticket.path, ticket.token, png, { contentType: "image/png" });
      if (upErr) {
        setError("The upload failed. Check your connection and try again.");
        return;
      }
      const saved = await saveSignature(ticket.path);
      if (!saved.ok) setError(saved.error);
      else router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card flex h-fit flex-col gap-3">
      <h2 className="text-sm">Signature</h2>
      <p className="text-sm text-muted">
        Printed above the line on every issued invoice, under the company name. Drafts and void invoices are never signed.
        Sign in dark ink on white paper and take a straight, close photo, or upload a scan.
      </p>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL; next/image would need the host configured
        <img src={url} alt="Current signature" className="max-h-28 w-auto self-start rounded-md border border-border bg-white p-3" />
      ) : (
        <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted">No signature yet: invoices show an empty signature line.</p>
      )}
      {error && (
        <p className="field-error" role="alert">
          <AlertIcon className="icon icon-sm" />
          {error}
        </p>
      )}
      {storageReady ? (
        <div className="flex flex-wrap gap-2">
          <label className={`btn btn-secondary btn-sm ${busy ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
            {busy ? "Uploading…" : url ? "Replace signature" : "Upload signature"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }} />
          </label>
          {url && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={removing || busy}
              onClick={() => startRemove(async () => {
                await removeSignature();
                router.refresh();
              })}>
              {removing ? "Removing…" : "Remove"}
            </button>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">Uploads need the Supabase secret key (SUPABASE_SERVICE_ROLE_KEY) in the environment.</p>
      )}
    </section>
  );
}
