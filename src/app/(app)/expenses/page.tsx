import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, PlusIcon, ReceiptIcon, SearchIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { UrlFilters } from "@/components/url-filters";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPENSE_STATUS, formatDate } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { awaitingDecisionBy, projectScope } from "@/lib/permissions";
import { expenseWhere, filtersToQuery, readExpenseFilters } from "./filters";

export const metadata: Metadata = { title: "Expenses" };

const LIMIT = 200;
// Columns: description, project, category, date, amount, status (from the design).
const COLS = { "--dt-cols": "1.6fr 1fr 0.9fr 0.9fr 0.9fr 0.9fr" } as React.CSSProperties;

export default async function ExpensesPage(props: PageProps<"/expenses">) {
  const user = await requireUser();
  const params = await props.searchParams;
  const f = readExpenseFilters(params);
  const where = expenseWhere(user, f);
  const awaitingWhere = awaitingDecisionBy(user);
  const isStaff = user.role === "SITE_STAFF";
  const canExport = user.role === "DIRECTOR" || user.role === "ACCOUNTS";
  const narrowed = Boolean(f.q || f.project || f.status || f.category || f.awaiting);

  const [expenses, total, sum, awaitingCount, projects, categories] = await Promise.all([
    db.expense.findMany({
      where,
      orderBy: [{ spentOn: "desc" }, { createdAt: "desc" }],
      take: LIMIT,
      select: {
        id: true,
        description: true,
        amountKobo: true,
        status: true,
        spentOn: true,
        project: { select: { code: true } },
        category: { select: { name: true } },
        submittedBy: { select: { name: true } },
      },
    }),
    db.expense.count({ where }),
    db.expense.aggregate({ where, _sum: { amountKobo: true } }),
    awaitingWhere ? db.expense.count({ where: awaitingWhere }) : Promise.resolve(0),
    db.project.findMany({
      where: isStaff ? { expenses: { some: { submittedById: user.id } } } : projectScope(user),
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    db.expenseCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const toggleAwaiting = filtersToQuery({ ...f, awaiting: !f.awaiting });

  return (
    <>
      <div className="mb-4.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h1 className="text-[19px]">{isStaff ? "My expenses" : "Expenses"}</h1>
          {total > 0 && (
            <span className="text-[13px] text-muted">
              {total === 1 ? "1 expense" : `${total} expenses`} · {formatNaira(sum._sum.amountKobo ?? 0n)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && total > 0 && (
            <a href={`/expenses/export${filtersToQuery(f)}`} className="btn btn-secondary btn-sm" download>
              Download CSV
            </a>
          )}
          <Link href="/expenses/new" className="btn btn-primary btn-sm">
            <PlusIcon className="icon icon-sm" />
            Log expense
          </Link>
        </div>
      </div>

      {params.withdrawn === "1" && (
        <p className="alert alert-ok mb-4" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          Expense withdrawn.
        </p>
      )}

      {awaitingWhere && (
        <Link
          href={`/expenses${toggleAwaiting}`}
          aria-pressed={f.awaiting}
          className={`mb-4.5 inline-flex h-[38px] items-center gap-2 rounded-full border px-3.5 text-[13.5px] font-semibold ${
            f.awaiting ? "border-accent-strong bg-accent-strong text-on-accent" : "border-border text-fg hover:border-fg"
          }`}
        >
          Awaiting my approval <span className="ds-mono">({awaitingCount})</span>
        </Link>
      )}

      <UrlFilters
        key={`${f.q}|${f.project}|${f.status}|${f.category}|${f.awaiting}`}
        search={{ value: f.q, placeholder: "Search by description", label: "Search expenses" }}
        keep={f.awaiting ? { awaiting: "1" } : {}}
        selects={[
          { name: "project", label: "Filter by project", value: f.project, emptyLabel: "All projects", options: projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })) },
          { name: "status", label: "Filter by status", value: f.status, emptyLabel: "All statuses", options: Object.entries(EXPENSE_STATUS).map(([value, m]) => ({ value, label: m.label })) },
          { name: "category", label: "Filter by category", value: f.category, emptyLabel: "All categories", options: categories.map((c) => ({ value: c.id, label: c.name })) },
        ]}
      />
      {f.awaiting && <AwaitingNote />}

      {expenses.length === 0 ? (
        <div className="card empty-state">
          {narrowed ? (
            <>
              <SearchIcon className="icon icon-lg mx-auto mb-3" />
              <h3>{f.awaiting && !f.q && !f.project && !f.status && !f.category ? "Nothing waiting for you" : "No expenses match these filters"}</h3>
              <p className="text-sm">
                <Link href="/expenses" className="font-semibold text-accent-strong underline">Show all expenses</Link>
              </p>
            </>
          ) : (
            <>
              <ReceiptIcon className="icon icon-lg mx-auto mb-3" />
              <h3>No expenses yet</h3>
              <p className="text-sm">Log one with the button above. Add a photo of the receipt and it goes for approval.</p>
            </>
          )}
        </div>
      ) : (
        <div style={COLS}>
          <div className="dt-head" aria-hidden="true">
            <span>Description</span>
            <span>Project</span>
            <span>Category</span>
            <span>Date</span>
            <span>Amount</span>
            <span>Status</span>
          </div>
          <ul className="flex flex-col gap-2.5 min-[900px]:gap-1.5">
            {expenses.map((e) => (
              <li key={e.id}>
                <Link href={`/expenses/${e.id}`} className="dt-row card-interactive">
                  <span className="dt-cell flex-col items-start! gap-0!">
                    <strong className="w-full truncate text-sm">{e.description}</strong>
                    {!isStaff && <span className="w-full truncate text-xs text-muted">{e.submittedBy.name}</span>}
                  </span>
                  <Cell label="Project"><span className="ds-mono text-[13px]">{e.project.code}</span></Cell>
                  <Cell label="Category">{e.category.name}</Cell>
                  <Cell label="Date">{formatDate(e.spentOn)}</Cell>
                  <Cell label="Amount" num>{formatNaira(e.amountKobo)}</Cell>
                  <Cell label="Status"><StatusBadge meta={EXPENSE_STATUS[e.status]} /></Cell>
                </Link>
              </li>
            ))}
          </ul>
          {total > expenses.length && (
            <p className="mt-3 text-xs text-muted">Showing the latest {expenses.length} of {total}. Narrow the filters, or download the CSV for all of them.</p>
          )}
        </div>
      )}
    </>
  );
}

function AwaitingNote() {
  return <p className="-mt-2 mb-4 text-xs text-muted">Showing only expenses waiting for your decision.</p>;
}

function Cell({ label, num = false, children }: { label: string; num?: boolean; children: React.ReactNode }) {
  return (
    <span className={`dt-cell text-sm ${num ? "dt-num" : ""}`}>
      <span className="dt-cell-label font-sans">{label}</span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
