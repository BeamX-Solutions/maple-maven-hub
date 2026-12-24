import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { nextInvoiceNumber } from "@/lib/invoices";
import { renderInvoicePdf } from "@/lib/pdf/invoice-pdf";
import { sampleInvoicePdfData } from "@/lib/pdf/sample-invoice";
import { invoiceNumbering, invoiceTemplate, vatRateBp } from "@/lib/settings";
import { downloadObject } from "@/lib/storage";
import { lagosToday, toDateInput } from "@/lib/format";

// A sample invoice with the current settings (name, details, terms, signature, next number), for directors to
// check the layout before issuing a real one.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "DIRECTOR") return new Response("Not found.", { status: 404 });
  const [template, rate, numbering] = await Promise.all([invoiceTemplate(), vatRateBp(), invoiceNumbering()]);
  const year = Number(toDateInput(lagosToday(new Date()).start).slice(0, 4));
  const [signature, number] = await Promise.all([
    template.signaturePath ? downloadObject(template.signaturePath) : null,
    nextInvoiceNumber(db, numbering, year),
  ]);
  const pdf = await renderInvoicePdf(sampleInvoicePdfData(template, rate, signature, `${number} (sample)`));
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="sample-invoice.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}
