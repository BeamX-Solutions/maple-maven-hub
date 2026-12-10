"use client";

import { useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { AlertIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { uploadImage } from "@/lib/image-upload";
import { deleteTaskPhoto, finishTaskPhoto, startTaskPhoto } from "../actions";

export type PhotoView = { id: string; url: string | null; fileName: string; caption: string; canDelete: boolean };

export function TaskPhotos({ taskId, photos, canAdd }: { taskId: string; photos: PhotoView[]; canAdd: boolean }) {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function upload(files: FileList) {
    setError(null);
    const list = [...files];
    for (const [i, file] of list.entries()) {
      setProgress(list.length > 1 ? `Uploading ${i + 1} of ${list.length}…` : "Uploading…");
      const uploaded = await uploadImage(file, (meta) => startTaskPhoto(taskId, meta));
      if (!uploaded.ok) {
        setError(uploaded.error);
        break;
      }
      const done = await finishTaskPhoto(taskId, { path: uploaded.path, fileName: file.name });
      if (!done.ok) {
        setError(done.error ?? "The photo couldn't be saved.");
        break;
      }
    }
    setProgress(null);
  }

  return (
    <div className="flex flex-col gap-3">
      {photos.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((p) => (
            <li key={p.id} className="group relative aspect-square overflow-hidden rounded-md border border-border bg-surface-2">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noreferrer" title={p.caption}>
                  {/* Signed URL from private storage: a plain img, since next/image would cache it past its expiry */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Photo: ${p.fileName}. ${p.caption}`} className="h-full w-full object-cover" loading="lazy" />
                </a>
              ) : (
                <span className="grid h-full place-items-center p-2 text-center text-xs text-muted">Can&apos;t show this photo</span>
              )}
              {p.canDelete && (
                <form
                  action={deleteTaskPhoto.bind(null, p.id)}
                  onSubmit={(e) => {
                    if (!confirm("Delete this photo?")) e.preventDefault();
                  }}
                  className="absolute top-1 right-1"
                >
                  <DeleteButton />
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No photos yet.</p>
      )}

      {error && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {error}
        </p>
      )}

      {canAdd && (
        <label className={`btn btn-secondary btn-sm self-start ${progress ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
          <PlusIcon className="icon icon-sm" />
          {progress ?? "Add photos"}
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={!!progress}
            onChange={(e) => {
              const files = e.currentTarget.files;
              if (files?.length) startTransition(() => upload(files));
              e.currentTarget.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}

function DeleteButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-label="Delete photo" title="Delete photo"
      className="grid h-8 w-8 place-items-center rounded-md bg-surface/90 text-muted shadow-sm hover:text-red-fg">
      <TrashIcon className="icon icon-sm" />
    </button>
  );
}
