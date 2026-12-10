import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, InvoiceIcon, PlusIcon, SearchIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { UrlFilters } from "@/components/url-filters";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, INVOICE_STATUS, lagosToday } from "@/lib/format";
import { effectiveStatus, invoiceFigures, isDraftNumber, OPEN_STATUSES } from "@/lib/invoices";
import { formatNaira } from "@/lib/money";
import { can, invoiceScope, projectScope } from "@/lib/permissions";
import { filtersToQuery, invoiceWhere, readInvoiceFilters } from "./filters";

export const metadata: Metadata = { title: "Invoices" };

const LIMIT = 200;
const COLS = { "--dt-cols": "1.5fr 1fr 0.8fr 0.8fr 0.95fr 0.95fr 0.8fr" } as React.CSSProperties;
const money = { lines: { select: { quantity: true, unitPriceKobo: true } }, payments: { select: { amountKobo: true } } } as const;

export default async function InvoicesPage(props: PageProps<"/invoices">) {
  const user = await requireUser(["DIRECTOR", "ACCOUNTS", "PROJECT_MANAGER"]);
  const params = await props.searchParams;
  const f = readInvoiceFilters(params);
  const todayStart = lagosToday(new Date()).start;
  const where = invoiceWhere(user, f, todayStart);
  const canIssue = can.issueInvoice(user);
  const narrowed = Boolean(f.q || f.project || f.client || f.status);

  const [invoices, total, open, projects, clients] = await Promise.all([
    db.invoice.findMany({
      where,
      orderBy: [{ issueDate: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
      take: LIMIT,
      select: {
        id: true,
        number: true,
        status: true,
        issueDate: true,
        dueDate: true,
        vatRateBp: true,
        client: { select: { name: true } },
        project: { select: { code: true } },
        ...money,
      },
    }),
    db.invoice.count({ where }),
    // Outstanding and overdue across everything the user can see, whatever the filters.
    db.invoice.findMany({
      where: { AND: [invoiceScope(user) ?? { id: "none" }, { status: { in: OPEN_STATUSES } }] },
      select: { dueDate: true, vatRateBp: true, ...money },
    }),
    db.project.findMany({ where: projectScope(user), select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    db.client.findMany({ where: { invoices: { some: invoiceScope(user) ?? { id: "none" } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  let outstanding = 0n;
  let overdue = 0n;
  let overdueCount = 0;
  for (const inv of open) {
    const { balance } = invoiceFigures(inv);
    outstanding += balance;
    if (inv.dueDate < todayStart) {
      overdue += balance;
      overdueCount++;
    }
  }

  return (
    <>
      <div className="mb-4.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h1 className="text-[19px]">Invoices</h1>
          {total > 0 && <span className="text-[13px] text-muted">{total === 1 ? "1 invoice" : `${total} invoices`}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {canIssue && total > 0 && (
            <a href={`/invoices/export${filtersToQuery(f)}`} className="btn btn-secondary btn-sm" download>Download CSV</a>
          )}
          {canIssue && (
            <Link href="/invoices/new" className="btn btn-primary btn-sm">
              <PlusIcon className="icon icon-sm" />
              New invoice
            </Link>
          )}
        </div>
      </div>

      {params.deleted === "1" && (
        <p className="alert alert-ok mb-4" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          Draft deleted.
        </p>
      )}

      {open.length > 0 && (
        <div className="mb-4.5 grid grid-cols-2 gap-3 sm:max-w-[520px]">
          <Link href="/invoices?status=open" className="card card-interactive flex flex-col gap-0.5 py-3.5!">
            <span className="text-xs text-muted">Outstanding · {open.length}</span>
            <span className="ds-mono text-lg font-bold">{formatNaira(outstanding)}</span>
          </Link>
          <Link href="/invoices?status=OVERDUE" className="card card-interactive flex flex-col gap-0.5 py-3.5!">
            <span className="text-xs text-muted">Overdue · {overdueCount}</span>
            <span className={`ds-mono text-lg font-bold ${overdue > 0n ? "text-red-fg" : ""}`}>{formatNaira(overdue)}</span>
          </Link>
        </div>
      )}

      <UrlFilters
        key={`${f.q}|${f.project}|${f.client}|${f.status}`}
        search={{ value: f.q, placeholder: "Search number, client or project", label: "Search invoices" }}
        selects={[
          {
            name: "status",
            label: "Filter by status",
            value: f.status,
            emptyLabel: "All statuses",
            options: [{ value: "open", label: "Unpaid (sent, part-paid, overdue)" }, ...Object.entries(INVOICE_STATUS).map(([value, m]) => ({ value, label: m.label }))],
          },
          { name: "project", label: "Filter by project", value: f.project, emptyLabel: "All projects", options: projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })) },
          { name: "client", label: "Filter by client", value: f.client, emptyLabel: "All clients", options: clients.map((c) => ({ value: c.id, label: c.name })) },
        ]}
      />

      {invoices.length === 0 ? (
        <div className="card empty-state">
          {narrowed ? (
            <>
              <SearchIcon className="icon icon-lg mx-auto mb-3" />
              <h3>No invoices match these filters</h3>
              <p className="text-sm">
                <Link href="/invoices" className="font-semibold text-accent-strong underline">Show all invoices</Link>
              </p>
            </>
          ) : (
            <>
              <InvoiceIcon className="icon icon-lg mx-auto mb-3" />
              <h3>No invoices yet</h3>
              <p className="text-sm">
                {canIssue ? "Raise one with the button above, or from a project's Invoices tab." : "Invoices raised by accounts for your projects will appear here."}
              </p>
            </>
          )}
        </div>
      ) : (
        <div style={COLS}>
          <div className="dt-head" aria-hidden="true">
            <span>Invoice</span>
            <span>Project</span>
            <span>Issued</span>
            <span>Due</span>
            <span>Total</span>
            <span>Balance</span>
            <span>Status</span>
          </div>
          <ul className="flex flex-col gap-2.5 min-[900px]:gap-1.5">
            {invoices.map((inv) => {
              const fig = invoiceFigures(inv);
              const status = effectiveStatus(inv, todayStart);
              const draft = isDraftNumber(inv.number);
              return (
                <li key={inv.id}>
                  <Link href={`/invoices/${inv.id}`} className="dt-row card-interactive">
                    <span className="dt-cell flex-col items-start! gap-0!">
                      <strong className={`w-full truncate text-sm ${draft ? "" : "ds-mono"}`}>{draft ? "Draft" : inv.number}</strong>
                      <span className="w-full truncate text-xs text-muted">{inv.client.name}</span>
                    </span>
                    <Cell label="Project"><span className="ds-mono text-[13px]">{inv.project.code}</span></Cell>
                    <Cell label="Issued">{inv.issueDate ? formatDate(inv.issueDate) : "—"}</Cell>
                    <Cell label="Due">
                      <span className={status === "OVERDUE" ? "font-semibold text-red-fg" : ""}>{formatDate(inv.dueDate)}</span>
                    </Cell>
                    <Cell label="Total" num>{formatNaira(fig.gross)}</Cell>
                    <Cell label="Balance" num>{inv.status === "VOID" || draft ? "—" : formatNaira(fig.balance)}</Cell>
                    <Cell label="Status"><StatusBadge meta={INVOICE_STATUS[status]} /></Cell>
                  </Link>
                </li>
              );
            })}
          </ul>
          {total > invoices.length && (
            <p className="mt-3 text-xs text-muted">Showing the latest {invoices.length} of {total}. Narrow the filters{canIssue ? ", or download the CSV for all of them" : ""}.</p>
          )}
        </div>
      )}
    </>
  );
}

function Cell({ label, num = false, children }: { label: string; num?: boolean; children: React.ReactNode }) {
  return (
    <span className={`dt-cell text-sm ${num ? "dt-num" : ""}`}>
      <span className="dt-cell-label font-sans">{label}</span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
