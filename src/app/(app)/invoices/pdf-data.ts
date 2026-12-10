import "server-only";
import { db } from "@/lib/db";
import { lagosToday } from "@/lib/format";
import { effectiveStatus, invoiceFigures } from "@/lib/invoices";
import { lineKobo } from "@/lib/money";
import type { InvoicePdfData } from "@/lib/pdf/invoice-pdf";
import { invoiceTemplateText } from "@/lib/settings";

/** Everything the PDF prints. The caller has already checked the user may see this invoice. */
export async function loadInvoicePdfData(invoiceId: string): Promise<InvoicePdfData | null> {
  const [inv, template] = await Promise.all([
    db.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        client: true,
        project: { select: { code: true, name: true } },
        lines: { orderBy: { order: "asc" } },
        payments: { select: { amountKobo: true } },
      },
    }),
    invoiceTemplateText(),
  ]);
  if (!inv) return null;
  return {
    number: inv.number,
    status: effectiveStatus(inv, lagosToday(new Date()).start),
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    vatRateBp: inv.vatRateBp,
    client: { name: inv.client.name, email: inv.client.email, phone: inv.client.phone, address: inv.client.address },
    project: inv.project,
    lines: inv.lines.map((l) => ({
      description: l.description,
      quantity: l.quantity.toFixed(2),
      unitPriceKobo: l.unitPriceKobo,
      amountKobo: lineKobo(l.quantity, l.unitPriceKobo),
    })),
    totals: invoiceFigures(inv),
    notes: inv.notes,
    company: template.company,
    payment: template.payment,
  };
}
