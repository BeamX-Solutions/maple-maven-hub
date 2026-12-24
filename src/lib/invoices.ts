import "server-only";
import type { InvoiceStatus, Prisma } from "@prisma/client";
import { invoiceTotals } from "./money";
import type { InvoiceNumbering } from "./settings";

// Invoice lifecycle:
//   DRAFT --issue--> SENT --payments--> PART_PAID --> PAID
//   SENT / PART_PAID past the due date show as OVERDUE (computed on read, so no job is needed for the badge).
//   SENT with no payments --void--> VOID. Drafts can be deleted; issued invoices never are (numbers stay gapless).

/** Drafts get a throwaway unique number; the real one is assigned when the invoice is issued. */
export const DRAFT_NUMBER_PREFIX = "DRAFT-";
export const isDraftNumber = (n: string) => n.startsWith(DRAFT_NUMBER_PREFIX);
export const draftNumber = () => `${DRAFT_NUMBER_PREFIX}${crypto.randomUUID()}`;

export const OPEN_STATUSES: InvoiceStatus[] = ["SENT", "PART_PAID", "OVERDUE"];

/** What the invoice should show: open invoices past their due date are overdue. */
export function effectiveStatus(inv: { status: InvoiceStatus; dueDate: Date }, todayStart: Date): InvoiceStatus {
  return OPEN_STATUSES.includes(inv.status) && inv.dueDate < todayStart ? "OVERDUE" : inv.status;
}

/** Prisma filter for a status as the list shows it (OVERDUE and SENT/PART_PAID depend on the due date). */
export function statusWhere(status: InvoiceStatus, todayStart: Date): Prisma.InvoiceWhereInput {
  if (status === "OVERDUE") return { status: { in: OPEN_STATUSES }, dueDate: { lt: todayStart } };
  if (status === "SENT" || status === "PART_PAID") return { status, dueDate: { gte: todayStart } };
  return { status };
}

/** Stored status after the payments change. */
export function statusFromPayments(gross: bigint, paid: bigint): InvoiceStatus {
  if (paid >= gross && gross > 0n) return "PAID";
  return paid > 0n ? "PART_PAID" : "SENT";
}

export function invoiceFigures(inv: {
  vatRateBp: number;
  lines: { quantity: { toFixed(dp: number): string }; unitPriceKobo: bigint }[];
  payments: { amountKobo: bigint }[];
}) {
  const totals = invoiceTotals(inv.lines, inv.vatRateBp);
  const paid = inv.payments.reduce((sum, p) => sum + p.amountKobo, 0n);
  return { ...totals, paid, balance: totals.gross - paid };
}

/**
 * The next invoice number. Call inside the transaction that saves it.
 * running: prefix + one more than the highest issued so far, and never below `start` (161 after 160 issued elsewhere).
 * yearly: prefix + year + four digits, e.g. MMD-2027-0001.
 */
export async function nextInvoiceNumber(tx: Prisma.TransactionClient, cfg: InvoiceNumbering, year: number): Promise<string> {
  if (cfg.style === "yearly") {
    const stem = `${cfg.prefix}${year}-`;
    return `${stem}${String(maxNumber(await numbersStartingWith(tx, stem), stem) + 1).padStart(4, "0")}`;
  }
  const max = maxNumber(await numbersStartingWith(tx, cfg.prefix), cfg.prefix);
  return `${cfg.prefix}${Math.max(max + 1, cfg.start)}`;
}

async function numbersStartingWith(tx: Prisma.TransactionClient, stem: string): Promise<string[]> {
  const rows = await tx.invoice.findMany({
    where: { number: { startsWith: stem }, NOT: { number: { startsWith: DRAFT_NUMBER_PREFIX } } },
    select: { number: true },
  });
  return rows.map((r) => r.number);
}

/** The highest n among numbers that are exactly `stem` + digits (so 2027-0001 doesn't count as a running number). */
function maxNumber(numbers: string[], stem: string): number {
  let max = 0;
  for (const num of numbers) {
    const rest = num.slice(stem.length);
    if (!/^\d{1,9}$/.test(rest)) continue;
    max = Math.max(max, Number(rest));
  }
  return max;
}

export const PAYMENT_METHODS = ["Bank transfer", "Cheque", "Cash", "POS"] as const;
