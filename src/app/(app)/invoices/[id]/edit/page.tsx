import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { toDateInput } from "@/lib/format";
import { vatPercentLabel } from "@/lib/invoice-math";
import { koboToInput } from "@/lib/money";
import { invoiceScope } from "@/lib/permissions";
import { updateInvoice } from "../../actions";
import { invoiceFormOptions } from "../../form-options";
import { InvoiceForm } from "../../invoice-form";
import { DeleteDraftButton } from "../invoice-buttons";

export const metadata: Metadata = { title: "Edit invoice" };

export default async function EditInvoicePage(props: PageProps<"/invoices/[id]/edit">) {
  const user = await requireUser(["DIRECTOR", "ACCOUNTS"]);
  const { id } = await props.params;
  const inv = await db.invoice.findFirst({
    where: { AND: [{ id }, invoiceScope(user) ?? { id: "none" }] },
    include: { lines: { orderBy: { order: "asc" } }, project: { select: { code: true } } },
  });
  if (!inv) notFound();
  if (inv.status !== "DRAFT") redirect(`/invoices/${id}`);
  const { projects, clients } = await invoiceFormOptions(user);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/invoices" className="hover:underline">Invoices</Link> /{" "}
        <Link href={`/invoices/${id}`} className="hover:underline">Draft for {inv.project.code}</Link> / Edit
      </nav>
      <h1 className="mb-6 text-[21px]">Edit draft invoice</h1>
      <InvoiceForm
        action={updateInvoice.bind(null, id)}
        initial={{
          projectId: inv.projectId,
          clientId: inv.clientId,
          newClientName: "",
          newClientEmail: "",
          newClientAddress: "",
          dueDate: toDateInput(inv.dueDate),
          vatPercent: vatPercentLabel(inv.vatRateBp),
          notes: inv.notes ?? "",
          lines: inv.lines.map((l) => ({
            heading: l.isHeading,
            description: l.description,
            quantity: l.quantity.toFixed(2).replace(/\.00$/, ""),
            unitPrice: koboToInput(l.unitPriceKobo).replace(/\.00$/, ""),
          })),
        }}
        projects={projects}
        clients={clients}
        submitLabel="Save draft"
        cancelHref={`/invoices/${id}`}
      />
      <section className="mt-10 max-w-[560px] border-t border-border pt-5">
        <h2 className="mb-1.5 text-sm">Delete this draft</h2>
        <p className="mb-3 text-sm text-muted">Drafts have no number yet, so deleting one leaves no gap.</p>
        <DeleteDraftButton invoiceId={id} />
      </section>
    </>
  );
}
