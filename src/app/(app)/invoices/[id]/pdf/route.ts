import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isDraftNumber } from "@/lib/invoices";
import { invoiceScope } from "@/lib/permissions";
import { renderInvoicePdf } from "@/lib/pdf/invoice-pdf";
import { loadInvoicePdfData } from "../../pdf-data";

// The invoice as a PDF, opened in the browser (Save or Print from there). Drafts render with a DRAFT stamp.
export async function GET(_request: Request, ctx: RouteContext<"/invoices/[id]/pdf">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const scope = invoiceScope(user);
  const { id } = await ctx.params;
  const allowed = scope && (await db.invoice.findFirst({ where: { AND: [{ id }, scope] }, select: { id: true } }));
  if (!allowed) return new Response("Invoice not found.", { status: 404 });

  const data = await loadInvoicePdfData(id);
  if (!data) return new Response("Invoice not found.", { status: 404 });
  const pdf = await renderInvoicePdf(data);
  const name = isDraftNumber(data.number) ? `draft-invoice-${data.project.code}.pdf` : `${data.number}.pdf`;
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
