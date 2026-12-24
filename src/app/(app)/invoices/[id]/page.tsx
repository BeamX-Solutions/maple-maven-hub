import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertIcon, CheckIcon, DownloadIcon, PencilIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysOverdue, formatDate, INVOICE_STATUS, lagosToday, toDateInput } from "@/lib/format";
import { effectiveStatus, invoiceFigures, OPEN_STATUSES, PAYMENT_METHODS } from "@/lib/invoices";
import { formatNaira, lineKobo } from "@/lib/money";
import { can, invoiceScope } from "@/lib/permissions";
import { ClientDetails, DeletePaymentButton, InvoiceActions, PaymentForm } from "./invoice-buttons";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage(props: PageProps<"/invoices/[id]">) {
  const user = await requireUser(["DIRECTOR", "ACCOUNTS", "PROJECT_MANAGER"]);
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const inv = await db.invoice.findFirst({
    where: { AND: [{ id }, invoiceScope(user) ?? { id: "none" }] },
    include: {
      client: true,
      project: { select: { id: true, code: true, name: true } },
      lines: { orderBy: { order: "asc" } },
      payments: { orderBy: { paidOn: "asc" }, include: { recordedBy: { select: { name: true } } } },
      createdBy: { select: { name: true } },
    },
  });
  if (!inv) notFound();

  const now = new Date();
  const today = lagosToday(now);
  const status = effectiveStatus(inv, today.start);
  const figures = invoiceFigures(inv);
  const isDraft = inv.status === "DRAFT";
  const isOpen = OPEN_STATUSES.includes(inv.status);
  const canIssue = can.issueInvoice(user);
  const canPay = can.recordPayment(user) && isOpen;
  const title = isDraft ? "Draft invoice" : inv.number;

  return (
    <div className="max-w-[1100px]">
      <nav aria-label="Breadcrumb" className="mb-3.5 text-[13px] text-muted">
        <Link href="/invoices" className="hover:underline">Invoices</Link> / {title}
      </nav>

      {query.saved === "1" && isDraft && (
        <p className="alert alert-ok mb-5" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          Draft saved. Check it, download the PDF if you like, then issue it.
        </p>
      )}
      {status === "OVERDUE" && (
        <p className="mb-5 flex items-center gap-2.5 rounded-md bg-red-bg px-3.5 py-3 text-[13.5px] font-semibold text-red-fg">
          <AlertIcon className="icon icon-sm" />
          {formatNaira(figures.balance)} is {daysLabel(daysOverdue(inv.dueDate, now))} overdue (due {formatDate(inv.dueDate)}).
        </p>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className={isDraft ? "text-[21px]" : "ds-mono text-[21px]"}>{title}</h1>
          <StatusBadge meta={INVOICE_STATUS[status]} />
        </div>
        <div className="flex flex-wrap gap-2">
          {isDraft && canIssue && (
            <Link href={`/invoices/${inv.id}/edit`} className="btn btn-secondary btn-sm">
              <PencilIcon className="icon icon-sm" />
              Edit
            </Link>
          )}
          <a href={`/invoices/${inv.id}/pdf`} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
            <DownloadIcon className="icon icon-sm" />
            {isDraft ? "Preview PDF" : "PDF"}
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          <section className="card overflow-x-auto p-0!" aria-label="Line items">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th className="px-4 py-3 font-semibold">Item</th>
                  <th className="px-3 py-3 text-right font-semibold">Price</th>
                  <th className="px-3 py-3 text-right font-semibold">Quantity</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {inv.lines.map((l) =>
                  l.isHeading ? (
                    <tr key={l.id} className="border-b border-border bg-surface-2 last:border-b-0">
                      <th scope="rowgroup" colSpan={4} className="px-4 pt-4 pb-2 text-left text-xs font-semibold tracking-wide uppercase">
                        {l.description}
                      </th>
                    </tr>
                  ) : (
                    <tr key={l.id} className="border-b border-border align-top last:border-b-0">
                      <td className="px-4 py-3 whitespace-pre-line">{l.description}</td>
                      <td className="ds-mono px-3 py-3 text-right">{formatNaira(l.unitPriceKobo)}</td>
                      <td className="ds-mono px-3 py-3 text-right">{l.quantity.toFixed(2).replace(/\.00$/, "")}</td>
                      <td className="ds-mono px-4 py-3 text-right font-semibold">{formatNaira(lineKobo(l.quantity, l.unitPriceKobo))}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            <dl className="ml-auto flex max-w-[340px] flex-col gap-1.5 border-t border-border px-4 py-3.5 text-sm">
              <Total label="Subtotal" value={formatNaira(figures.net)} />
              <Total label={`VAT (${inv.vatRateBp / 100}%)`} value={formatNaira(figures.vat)} />
              <Total label="Total" value={formatNaira(figures.gross)} strong />
              {figures.paid > 0n && (
                <>
                  <Total label="Paid" value={`−${formatNaira(figures.paid)}`} />
                  <Total label="Balance due" value={formatNaira(figures.balance)} strong />
                </>
              )}
            </dl>
          </section>

          {inv.notes && (
            <section className="card">
              <h2 className="mb-2 text-sm">Notes</h2>
              <p className="text-sm whitespace-pre-line">{inv.notes}</p>
            </section>
          )}

          {!isDraft && (
            <section className="card" aria-labelledby="payments-heading">
              <h2 id="payments-heading" className="mb-3.5 text-sm">Payments</h2>
              {inv.payments.length === 0 ? (
                <p className="mb-4 text-sm text-muted">No payments recorded yet.</p>
              ) : (
                <ul className="mb-4 flex flex-col">
                  {inv.payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2.5 last:border-b-0">
                      <span className="flex min-w-0 flex-col">
                        <span className="ds-mono text-sm font-semibold">{formatNaira(p.amountKobo)}</span>
                        <span className="text-xs text-muted">
                          {formatDate(p.paidOn)}
                          {p.method && ` · ${p.method}`}
                          {p.reference && ` · ${p.reference}`} · recorded by {p.recordedBy.name}
                        </span>
                      </span>
                      {can.recordPayment(user) && inv.status !== "VOID" && (
                        <DeletePaymentButton paymentId={p.id} label={formatNaira(p.amountKobo)} />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canPay && (
                <PaymentForm invoiceId={inv.id} methods={PAYMENT_METHODS} today={toDateInput(today.start)} balanceLabel={formatNaira(figures.balance)} />
              )}
              {inv.status === "PAID" && <p className="text-sm font-semibold text-green-fg">Paid in full.</p>}
            </section>
          )}
        </div>

        <div className="flex flex-col gap-5">
          {canIssue && inv.status !== "VOID" && (isDraft || inv.client.email || isOpen) && (
            <section className="card" aria-label="Actions">
              {isDraft && (
                <p className="mb-3.5 text-sm text-muted">
                  Issuing gives it the next number and today&apos;s date, and emails the PDF to the client.
                </p>
              )}
              <InvoiceActions
                invoiceId={inv.id}
                status={isDraft ? "DRAFT" : isOpen ? "OPEN" : "CLOSED"}
                clientEmail={inv.client.email}
                canVoid={isOpen && inv.payments.length === 0}
              />
            </section>
          )}

          <section className="card">
            <h2 className="mb-3 text-xs font-bold tracking-wide text-muted uppercase">Bill to</h2>
            <ClientDetails
              invoiceId={inv.id}
              canEdit={canIssue}
              client={{ name: inv.client.name, email: inv.client.email ?? "", phone: inv.client.phone ?? "", address: inv.client.address ?? "" }}
            />
          </section>

          <section className="card">
            <dl className="flex flex-col gap-3 text-sm">
              <Fact label="Project">
                <Link href={`/projects/${inv.project.id}?tab=invoices`} className="hover:underline">
                  {inv.project.code} · {inv.project.name}
                </Link>
              </Fact>
              <Fact label="Issued">{inv.issueDate ? formatDate(inv.issueDate) : "Not yet"}</Fact>
              <Fact label="Due">{formatDate(inv.dueDate)}</Fact>
              <Fact label="Raised by">{inv.createdBy.name}</Fact>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}

const daysLabel = (n: number) => (n === 1 ? "1 day" : `${n} days`);

function Total({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-t border-border pt-1.5 text-[15px] font-bold" : "text-muted"}`}>
      <dt>{label}</dt>
      <dd className={`ds-mono ${strong ? "" : "text-fg"}`}>{value}</dd>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}
