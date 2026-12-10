import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { lagosToday, toDateInput } from "@/lib/format";
import { vatPercentLabel } from "@/lib/invoice-math";
import { vatRateBp } from "@/lib/settings";
import { createInvoice } from "../actions";
import { invoiceFormOptions } from "../form-options";
import { InvoiceForm } from "../invoice-form";

export const metadata: Metadata = { title: "New invoice" };

const DEFAULT_TERMS_DAYS = 30;

export default async function NewInvoicePage(props: PageProps<"/invoices/new">) {
  const user = await requireUser(["DIRECTOR", "ACCOUNTS"]);
  const query = await props.searchParams;
  const [{ projects, clients }, vatBp] = await Promise.all([invoiceFormOptions(user), vatRateBp()]);

  const wanted = typeof query.project === "string" ? query.project : "";
  const project = projects.find((p) => p.value === wanted);
  const due = new Date(lagosToday(new Date()).start.getTime() + DEFAULT_TERMS_DAYS * 24 * 60 * 60 * 1000);
  const back = project ? `/projects/${project.value}?tab=invoices` : "/invoices";

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/invoices" className="hover:underline">Invoices</Link> / New
      </nav>
      <h1 className="mb-1 text-[21px]">New invoice</h1>
      <p className="mb-6 max-w-[560px] text-sm text-muted">Saved as a draft first. Nothing is sent until you issue it.</p>
      {projects.length === 0 ? (
        <div className="card empty-state max-w-[560px]">
          <h3>No projects to invoice</h3>
          <p className="text-sm">Create a project first, then raise its invoices here.</p>
        </div>
      ) : (
        <InvoiceForm
          action={createInvoice}
          initial={{
            projectId: project?.value ?? "",
            clientId: project?.clientId ?? "",
            newClientName: "",
            newClientEmail: "",
            newClientAddress: "",
            dueDate: toDateInput(due),
            vatPercent: vatPercentLabel(vatBp),
            notes: "",
            lines: [],
          }}
          projects={projects}
          clients={clients}
          submitLabel="Save draft"
          cancelHref={back}
        />
      )}
    </>
  );
}
