import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { csvResponse } from "@/lib/csv";
import { db } from "@/lib/db";
import { INVOICE_STATUS, lagosToday, toDateInput } from "@/lib/format";
import { effectiveStatus, invoiceFigures, isDraftNumber } from "@/lib/invoices";
import { koboToInput } from "@/lib/money";
import { invoiceWhere, readInvoiceFilters } from "../filters";

// CSV of the invoice list, with the same filters as the page. Amounts are plain numbers so spreadsheets can add them up.
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  if (user.role !== "DIRECTOR" && user.role !== "ACCOUNTS") return new Response("Not allowed.", { status: 403 });

  const todayStart = lagosToday(new Date()).start;
  const f = readInvoiceFilters(Object.fromEntries(request.nextUrl.searchParams));
  const invoices = await db.invoice.findMany({
    where: invoiceWhere(user, f, todayStart),
    orderBy: [{ issueDate: "asc" }, { createdAt: "asc" }],
    take: 20_000,
    include: {
      client: { select: { name: true } },
      project: { select: { code: true, name: true, site: { select: { name: true } } } },
      lines: { select: { quantity: true, unitPriceKobo: true } },
      payments: { select: { amountKobo: true, paidOn: true } },
    },
  });

  const header = ["Number", "Status", "Client", "Project code", "Project", "Site", "Issue date", "Due date", "Net (NGN)", "VAT rate %", "VAT (NGN)", "Total (NGN)", "Paid (NGN)", "Balance (NGN)", "Last payment"];
  const rows = invoices.map((inv) => {
    const fig = invoiceFigures(inv);
    const last = inv.payments.reduce<Date | null>((d, p) => (!d || p.paidOn > d ? p.paidOn : d), null);
    return [
      isDraftNumber(inv.number) ? "(draft)" : inv.number,
      INVOICE_STATUS[effectiveStatus(inv, todayStart)].label,
      inv.client.name,
      inv.project.code,
      inv.project.name,
      inv.project.site.name,
      inv.issueDate ? toDateInput(inv.issueDate) : "",
      toDateInput(inv.dueDate),
      koboToInput(fig.net),
      String(inv.vatRateBp / 100),
      koboToInput(fig.vat),
      koboToInput(fig.gross),
      koboToInput(fig.paid),
      koboToInput(inv.status === "VOID" ? 0n : fig.balance),
      last ? toDateInput(last) : "",
    ];
  });
  return csvResponse(`invoices-${toDateInput(new Date())}.csv`, [header, ...rows]);
}
