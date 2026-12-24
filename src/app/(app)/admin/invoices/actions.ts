"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { INVOICE_TEMPLATE_KEYS, invoiceTemplate } from "@/lib/settings";
import { createUploadTicket, objectInfo, removeObjects, type UploadTicket } from "@/lib/storage";
import { readInvoiceSettings, validateInvoiceSettings, type InvoiceSettingsErrors, type InvoiceSettingsValues } from "./settings-input";

// Directors only, like the rest of Admin. Each action checks again on the server.
const MANAGE = ["DIRECTOR"] as const;
const SIGNATURE_PREFIX = "settings/";

export type InvoiceSettingsState = {
  errors?: InvoiceSettingsErrors;
  values?: InvoiceSettingsValues;
  attempt?: number;
  saved?: boolean;
};

async function upsert(entries: [string, string][]) {
  await db.$transaction(
    entries.map(([key, value]) => db.setting.upsert({ where: { key }, create: { key, value }, update: { value } })),
  );
}

export async function saveInvoiceSettings(prev: InvoiceSettingsState, formData: FormData): Promise<InvoiceSettingsState> {
  await requireUser([...MANAGE]);
  const values = readInvoiceSettings(formData);
  const attempt = (prev.attempt ?? 0) + 1;
  const result = validateInvoiceSettings(values);
  if ("errors" in result) return { errors: result.errors, values, attempt };
  const d = result.data;
  await upsert([
    [INVOICE_TEMPLATE_KEYS.companyName, d.companyName],
    [INVOICE_TEMPLATE_KEYS.company, d.company],
    [INVOICE_TEMPLATE_KEYS.payment, d.payment],
    [INVOICE_TEMPLATE_KEYS.terms, d.terms],
    ["vat_rate_bp", String(d.vatRateBp)],
    ["invoice_numbering", d.numbering.style],
    ["invoice_prefix", d.numbering.prefix],
    ["invoice_next_number", String(d.numbering.start)],
  ]);
  revalidatePath("/admin/invoices");
  return { saved: true, attempt };
}

// ---------- Signature ----------

/** A one-time URL to upload the signature image (the browser has already turned it into a PNG). */
export async function signatureUploadTicket(meta: { mimeType: string; sizeBytes: number }): Promise<UploadTicket> {
  await requireUser([...MANAGE]);
  if (meta.mimeType !== "image/png") return { ok: false, error: "The signature must be sent as a PNG." };
  return createUploadTicket(SIGNATURE_PREFIX, meta.mimeType, meta.sizeBytes);
}

export async function saveSignature(path: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser([...MANAGE]);
  if (!path.startsWith(SIGNATURE_PREFIX) || path.includes("..") || !path.endsWith(".png")) return { ok: false, error: "Upload the image again." };
  const info = await objectInfo(path);
  if (!info) return { ok: false, error: "The upload didn't arrive. Try again." };
  const { signaturePath: old } = await invoiceTemplate();
  await upsert([[INVOICE_TEMPLATE_KEYS.signaturePath, path]]);
  if (old && old !== path) await removeObjects([old]);
  revalidatePath("/admin/invoices");
  return { ok: true };
}

export async function removeSignature(): Promise<void> {
  await requireUser([...MANAGE]);
  const { signaturePath: old } = await invoiceTemplate();
  await upsert([[INVOICE_TEMPLATE_KEYS.signaturePath, ""]]);
  if (old) await removeObjects([old]);
  revalidatePath("/admin/invoices");
}
