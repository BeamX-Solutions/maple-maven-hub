import "server-only";
import { db } from "./db";

// Values accounts and directors confirm, stored in the Setting table so they can change without new code.
// The defaults match prisma/seed.ts and are placeholders until the open questions are answered.

/** Expenses above this (kobo) need a director's sign-off after the PM or accounts approve. */
export async function directorLimitKobo(): Promise<bigint> {
  const row = await db.setting.findUnique({ where: { key: "director_approval_limit_kobo" } });
  try {
    return row ? BigInt(row.value) : 50_000_000n; // ₦500,000
  } catch {
    return 50_000_000n;
  }
}

/** Default VAT for new invoices, in basis points (750 = 7.5%). Each invoice keeps its own rate once saved. */
export async function vatRateBp(): Promise<number> {
  const row = await db.setting.findUnique({ where: { key: "vat_rate_bp" } });
  const n = row ? Number(row.value) : 750;
  return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : 750;
}

export type InvoiceNumbering = {
  /** running: 161, 162, … carrying on from the invoices issued before the app. yearly: MMD-2027-0001, restarting each January. */
  style: "running" | "yearly";
  /** Put in front of every number. May be blank. */
  prefix: string;
  /** Running style only: the lowest number the next invoice may take (e.g. 161 after 160 invoices issued elsewhere). */
  start: number;
};

export const INVOICE_NUMBERING_DEFAULT: InvoiceNumbering = { style: "running", prefix: "", start: 1 };

export async function invoiceNumbering(): Promise<InvoiceNumbering> {
  const rows = await db.setting.findMany({ where: { key: { in: ["invoice_numbering", "invoice_prefix", "invoice_next_number"] } } });
  const get = (key: string) => rows.find((r) => r.key === key)?.value.trim();
  const start = Number(get("invoice_next_number"));
  return {
    style: get("invoice_numbering") === "yearly" ? "yearly" : "running",
    prefix: get("invoice_prefix") ?? INVOICE_NUMBERING_DEFAULT.prefix,
    start: Number.isInteger(start) && start >= 1 ? start : INVOICE_NUMBERING_DEFAULT.start,
  };
}

export const INVOICE_TEMPLATE_DEFAULTS = {
  companyName: "Maple Maven Limited",
  terms: "By signing this document, the customer agrees to the services and conditions described in this document.",
};

export type InvoiceTemplate = {
  /** Printed at the top and on the signature block: invoices double as contracts, so the company's legal name. */
  companyName: string;
  /** Free text, one item per line: address, phone, email, TIN. May be empty. */
  company: string;
  /** Free text, one item per line: bank, account name and number. May be empty. */
  payment: string;
  /** The contract wording printed above the signature. May be empty. */
  terms: string;
  /** Storage path of the signature image (PNG), or "" for none. */
  signaturePath: string;
};

export const INVOICE_TEMPLATE_KEYS = {
  companyName: "invoice_company_name",
  company: "invoice_company_details",
  payment: "invoice_payment_details",
  terms: "invoice_terms",
  signaturePath: "invoice_signature_path",
} as const;

/** What invoice PDFs print besides the invoice itself. A setting that was never saved falls back to the default. */
export async function invoiceTemplate(): Promise<InvoiceTemplate> {
  const keys = Object.values(INVOICE_TEMPLATE_KEYS);
  const rows = await db.setting.findMany({ where: { key: { in: keys } } });
  const get = (key: string) => rows.find((r) => r.key === key)?.value.trim();
  return {
    companyName: get(INVOICE_TEMPLATE_KEYS.companyName) || INVOICE_TEMPLATE_DEFAULTS.companyName,
    company: get(INVOICE_TEMPLATE_KEYS.company) ?? "",
    payment: get(INVOICE_TEMPLATE_KEYS.payment) ?? "",
    terms: get(INVOICE_TEMPLATE_KEYS.terms) ?? INVOICE_TEMPLATE_DEFAULTS.terms,
    signaturePath: get(INVOICE_TEMPLATE_KEYS.signaturePath) ?? "",
  };
}

/**
 * Whether the daily job also emails clients when their invoice becomes overdue (day 1, 7, 14, 30).
 * Off unless the invoice_client_reminders setting is "on": accounts should agree before clients get automatic emails.
 */
export async function invoiceClientReminders(): Promise<boolean> {
  const row = await db.setting.findUnique({ where: { key: "invoice_client_reminders" } });
  return row?.value.trim().toLowerCase() === "on";
}
