import "server-only";
import { parseVatPercent } from "@/lib/invoice-math";
import { DRAFT_NUMBER_PREFIX } from "@/lib/invoices";
import type { InvoiceNumbering } from "@/lib/settings";

export type InvoiceSettingsValues = {
  companyName: string;
  company: string;
  payment: string;
  terms: string;
  vatPercent: string;
  style: string;
  prefix: string;
  nextNumber: string;
};

export type InvoiceSettingsErrors = Partial<Record<keyof InvoiceSettingsValues, string>>;

export type InvoiceSettingsData = {
  companyName: string;
  company: string;
  payment: string;
  terms: string;
  vatRateBp: number;
  numbering: InvoiceNumbering;
};

export function readInvoiceSettings(formData: FormData): InvoiceSettingsValues {
  const get = (key: string) => String(formData.get(key) ?? "");
  return {
    companyName: get("companyName"),
    company: get("company"),
    payment: get("payment"),
    terms: get("terms"),
    vatPercent: get("vatPercent"),
    style: get("style"),
    prefix: get("prefix"),
    nextNumber: get("nextNumber"),
  };
}

export function validateInvoiceSettings(v: InvoiceSettingsValues): { data: InvoiceSettingsData } | { errors: InvoiceSettingsErrors } {
  const errors: InvoiceSettingsErrors = {};
  const companyName = v.companyName.trim();
  if (!companyName) errors.companyName = "Enter the company's name as it should be signed.";
  else if (companyName.length > 120) errors.companyName = "Keep it under 120 characters.";

  const company = v.company.trim();
  if (company.length > 1000) errors.company = "Keep it under 1,000 characters.";
  const payment = v.payment.trim();
  if (payment.length > 1000) errors.payment = "Keep it under 1,000 characters.";
  const terms = v.terms.trim();
  if (terms.length > 3000) errors.terms = "Keep it under 3,000 characters.";

  const vatRateBp = parseVatPercent(v.vatPercent);
  if (vatRateBp === null) errors.vatPercent = "A percentage from 0 to 100, e.g. 7.5.";

  const style = v.style === "yearly" ? "yearly" : v.style === "running" ? "running" : null;
  if (!style) errors.style = "Choose how invoices are numbered.";

  const prefix = v.prefix.trim();
  if (prefix.length > 12) errors.prefix = "Keep it to 12 characters or fewer.";
  else if (!/^[A-Za-z0-9/-]*$/.test(prefix)) errors.prefix = "Letters, digits, - and / only.";
  else if (prefix.toUpperCase().startsWith(DRAFT_NUMBER_PREFIX)) errors.prefix = `It can't start with ${DRAFT_NUMBER_PREFIX}.`;

  const next = v.nextNumber.trim().replace(/,/g, "");
  const start = next === "" ? 1 : Number(next);
  if (!/^\d*$/.test(next) || !Number.isInteger(start) || start < 1 || start > 999_999_999) {
    errors.nextNumber = "A whole number, e.g. 161.";
  }

  if (Object.keys(errors).length > 0) return { errors };
  return { data: { companyName, company, payment, terms, vatRateBp: vatRateBp!, numbering: { style: style!, prefix, start } } };
}
