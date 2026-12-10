"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertIcon, CheckIcon, TrashIcon } from "@/components/icons";
import { uploadImage } from "@/lib/image-upload";
import { formatNaira, nairaToKobo } from "@/lib/money";
import { logExpense, startReceiptUpload, type ExpenseFormState } from "../actions";
import type { ExpenseFormValues } from "../expense-input";

type Option = { value: string; label: string };
type Props = { initial: ExpenseFormValues; projects: Option[]; categories: Option[]; today: string };

export function LogExpenseForm(props: Props) {
  const [state, action, pending] = useActionState<ExpenseFormState, FormData>(logExpense, {});
  return <Fields key={state.attempt ?? 0} {...props} state={state} formAction={action} pending={pending} />;
}

type Receipt = { path: string; name: string; preview: string };

function Fields({ initial, projects, categories, today, state, formAction, pending }: Props & {
  state: ExpenseFormState; formAction: (fd: FormData) => void; pending: boolean;
}) {
  const v = state.values ?? initial;
  const errors = state.errors ?? {};
  const errorCount = Object.keys(errors).length;
  const [amount, setAmount] = useState(v.amount);
  // After a failed submit the receipt is already uploaded: keep it (without a preview image).
  const [receipt, setReceipt] = useState<Receipt | null>(v.receiptPath ? { path: v.receiptPath, name: v.receiptName, preview: "" } : null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function pick(file: File) {
    setUploadError(null);
    setUploading(true);
    const preview = URL.createObjectURL(file);
    const result = await uploadImage(file, startReceiptUpload);
    setUploading(false);
    if (!result.ok) {
      URL.revokeObjectURL(preview);
      setUploadError(result.error);
      return;
    }
    setReceipt({ path: result.path, name: file.name, preview });
  }

  const receiptError = uploadError ?? errors.receiptPath;
  return (
    <form action={formAction} className="flex max-w-[560px] flex-col gap-4.5" noValidate>
      {(state.formError || errorCount > 0) && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {state.formError ?? (errorCount === 1 ? "One field needs fixing." : `${errorCount} fields need fixing.`)}
        </p>
      )}

      <Field id="projectId" label="Project" required error={errors.projectId}>
        <div className="select-wrap">
          <select className="select" id="projectId" name="projectId" defaultValue={v.projectId} required {...invalid("projectId", errors.projectId)}>
            <option value="">Choose a project</option>
            {projects.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
      </Field>

      <Field id="categoryId" label="Category" required error={errors.categoryId}>
        <div className="select-wrap">
          <select className="select" id="categoryId" name="categoryId" defaultValue={v.categoryId} required {...invalid("categoryId", errors.categoryId)}>
            <option value="">Choose a category</option>
            {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
      </Field>

      <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2 sm:gap-3">
        <Field id="amount" label="Amount (₦)" required error={errors.amount} help={preview(amount)}>
          <input className="input ds-mono text-xl font-semibold" id="amount" name="amount" inputMode="decimal" placeholder="0.00"
            value={amount} onChange={(e) => setAmount(e.target.value)} required {...invalid("amount", errors.amount)} />
        </Field>
        <Field id="spentOn" label="Date spent" required error={errors.spentOn}>
          <input className="input" id="spentOn" name="spentOn" type="date" max={today} defaultValue={v.spentOn} required {...invalid("spentOn", errors.spentOn)} />
        </Field>
      </div>

      <Field id="description" label="Description" required error={errors.description}>
        <textarea className="textarea" id="description" name="description" defaultValue={v.description} maxLength={500}
          placeholder="e.g. 50 bags of cement for the ground floor slab" required {...invalid("description", errors.description)} />
      </Field>

      <div>
        <span className="field-label" id="receipt-label">
          Receipt photo<span className="req" aria-hidden="true">*</span>
        </span>
        <input type="hidden" name="receiptPath" value={receipt?.path ?? ""} />
        <input type="hidden" name="receiptName" value={receipt?.name ?? ""} />
        {receipt ? (
          <div className="flex items-center gap-3 rounded-md border border-border bg-surface p-3">
            {receipt.preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={receipt.preview} alt="" className="h-12 w-12 flex-none rounded-sm object-cover" />
            ) : (
              <span className="grid h-12 w-12 flex-none place-items-center rounded-sm bg-green-bg text-green-fg">
                <CheckIcon className="icon icon-sm" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{receipt.name}</span>
              <span className="block text-xs text-green-fg">Uploaded</span>
            </span>
            <button type="button" className="btn-icon" aria-label="Remove photo" title="Remove photo" onClick={() => setReceipt(null)}>
              <TrashIcon className="icon icon-sm" />
            </button>
          </div>
        ) : (
          <label className={`relative block rounded-lg border-[1.5px] border-dashed bg-surface-2 px-4 py-7 text-center text-muted ${
            receiptError ? "border-red-fg" : "border-border"} ${uploading ? "opacity-70" : "cursor-pointer hover:border-accent"}`}>
            <svg className="icon icon-lg mx-auto mb-2.5" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7 10 4h4l2 3" /><circle cx="12" cy="13.5" r="3.5" />
            </svg>
            <span className="mb-0.5 block text-[13.5px] text-fg">{uploading ? "Uploading the photo…" : "Tap to take a photo or choose from your gallery"}</span>
            <span className="block text-xs">JPG or PNG, up to 10MB</span>
            <input type="file" accept="image/*" className="absolute inset-0 cursor-pointer opacity-0" aria-labelledby="receipt-label"
              disabled={uploading} aria-invalid={receiptError ? true : undefined}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (file) void pick(file);
              }} />
          </label>
        )}
        {receiptError && (
          <p className="field-error" role="alert">
            <AlertIcon className="icon icon-sm" />
            {receiptError}
          </p>
        )}
      </div>

      <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row">
        <Link href="/expenses" className="btn btn-secondary">Cancel</Link>
        <button type="submit" className="btn btn-primary sm:flex-1" disabled={pending || uploading}>
          {pending ? "Submitting…" : "Submit for approval"}
        </button>
      </div>
    </form>
  );
}

function preview(raw: string): string | undefined {
  if (!raw.trim()) return undefined;
  try {
    return formatNaira(nairaToKobo(raw));
  } catch {
    return undefined;
  }
}

const invalid = (id: string, error?: string) =>
  error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};

function Field({ id, label, required = false, help, error, children }: {
  id: string; label: string; required?: boolean; help?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className="field-label" htmlFor={id}>
        {label}
        {required && <span className="req" aria-hidden="true">*</span>}
      </label>
      {children}
      {error ? (
        <p className="field-error" id={`${id}-error`}>
          <AlertIcon className="icon icon-sm" />
          {error}
        </p>
      ) : (
        help && <p className="field-help">{help}</p>
      )}
    </div>
  );
}
