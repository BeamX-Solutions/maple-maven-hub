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

/** Invoice numbers are `<prefix><year>-<0001>`, e.g. MMD-2026-0001. */
export async function invoicePrefix(): Promise<string> {
  const row = await db.setting.findUnique({ where: { key: "invoice_prefix" } });
  return row?.value.trim() || "MMD-";
}

/**
 * Free text printed on invoice PDFs, one item per line. Optional until accounts confirms the template:
 * invoice_company_details (address, phone, email, TIN) and invoice_payment_details (bank, account name and number).
 */
export async function invoiceTemplateText(): Promise<{ company: string; payment: string }> {
  const rows = await db.setting.findMany({ where: { key: { in: ["invoice_company_details", "invoice_payment_details"] } } });
  const get = (key: string) => rows.find((r) => r.key === key)?.value.trim() ?? "";
  return { company: get("invoice_company_details"), payment: get("invoice_payment_details") };
}

/**
 * Whether the daily job also emails clients when their invoice becomes overdue (day 1, 7, 14, 30).
 * Off unless the invoice_client_reminders setting is "on": accounts should agree before clients get automatic emails.
 */
export async function invoiceClientReminders(): Promise<boolean> {
  const row = await db.setting.findUnique({ where: { key: "invoice_client_reminders" } });
  return row?.value.trim().toLowerCase() === "on";
}
