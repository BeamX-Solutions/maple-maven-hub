// The five tab panels of a project. The page has already checked the project is in the user's scope;
// tasks, expenses and invoices are still filtered through their own scopes, as everywhere else.

import type { Project, User } from "@prisma/client";
import { FlagBadge, StatusBadge } from "@/components/status-badge";
import Link from "next/link";
import { CheckIcon, DotIcon, PencilIcon, PlusIcon, RingIcon } from "@/components/icons";
import { db } from "@/lib/db";
import {
  daysOverdue,
  EXPENSE_STATUS,
  formatDate,
  INVOICE_STATUS,
  lagosToday,
  TASK_STATUS,
} from "@/lib/format";
import { formatNaira, formatNairaShort } from "@/lib/money";
import { effectiveStatus, invoiceFigures, isDraftNumber } from "@/lib/invoices";
import { can, expenseScope, invoiceScope, taskScope } from "@/lib/permissions";
import { approvedSpendByProject, budgetFigures } from "@/lib/projects";
import { loadPhases, phaseStates } from "./phases/data";
import { MilestoneDate, MilestoneToggle } from "./phases/planner";

const LIST_LIMIT = 15;

// ---------- Overview ----------

export async function OverviewTab({ project, showBudget }: { project: Pick<Project, "id" | "budgetKobo" | "description">; showBudget: boolean }) {
  const spent = (await approvedSpendByProject([project.id])).get(project.id) ?? 0n;
  const { remaining, over, pct } = budgetFigures(project.budgetKobo, spent);

  return (
    <div className="flex flex-col gap-5">
      {!showBudget ? (
        <div className="card">
          <h2 className="mb-3 text-[14.5px]">Spend</h2>
          <dl className="grid grid-cols-3 gap-2">
            <BudgetFigure label="Spent (approved)" value={formatNairaShort(spent)} title={formatNaira(spent)} />
          </dl>
        </div>
      ) : (
      <div className="card">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[14.5px]">Budget</h2>
          {over && <FlagBadge>Over budget</FlagBadge>}
        </div>
        <div className={`budget-bar h-2.5! ${over ? "is-over" : ""}`} role="img" aria-label={`${Math.round(pct)}% of budget spent`}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          <BudgetFigure label="Budget" value={formatNairaShort(project.budgetKobo)} title={formatNaira(project.budgetKobo)} />
          <BudgetFigure label="Spent (approved)" value={formatNairaShort(spent)} title={formatNaira(spent)} />
          <BudgetFigure
            label={over ? "Over by" : "Remaining"}
            value={formatNairaShort(over ? -remaining : remaining)}
            title={formatNaira(over ? -remaining : remaining)}
            warn={over}
          />
        </dl>
      </div>
      )}

      <div className="card">
        <h2 className="mb-2.5 text-[14.5px]">Description</h2>
        {project.description ? (
          <p className="text-sm leading-relaxed whitespace-pre-line">{project.description}</p>
        ) : (
          <p className="text-sm text-muted">No description yet.</p>
        )}
      </div>
    </div>
  );
}

function BudgetFigure({ label, value, title, warn = false }: { label: string; value: string; title: string; warn?: boolean }) {
  return (
    <div className="flex flex-col-reverse gap-0.5">
      <dt className="stat-label">{label}</dt>
      <dd className={`stat-num text-lg! ${warn ? "text-red-fg" : ""}`} title={title}>
        {value}
      </dd>
    </div>
  );
}

// ---------- Phases & milestones ----------

export async function PhasesTab({ projectId, canPlan }: { projectId: string; canPlan: boolean }) {
  const phases = await loadPhases(projectId);
  const planHref = `/projects/${projectId}/phases`;
  if (phases.length === 0) {
    return (
      <div className="card empty-state">
        <h3>No phases yet</h3>
        <p className="text-sm">
          {canPlan
            ? "Break the project into phases and add the milestones that mark progress."
            : "Phases and milestones will appear here once the project is planned."}
        </p>
        {canPlan && (
          <Link href={planHref} className="btn btn-primary btn-sm mt-4">
            Plan phases
          </Link>
        )}
      </div>
    );
  }

  const states = phaseStates(phases);
  return (
    <>
      {canPlan && (
        <div className="mb-3 flex justify-end">
          <Link href={planHref} className="btn btn-secondary btn-sm">
            <PencilIcon className="icon icon-sm" />
            Edit phases & milestones
          </Link>
        </div>
      )}
      <ol className="card">
        {phases.map((phase) => {
          const state = states.get(phase.id);
          return (
            <li key={phase.id} className="phase-item">
              <div className="mb-2.5 flex items-center gap-2.5">
                <span className={`phase-dot ${state === "done" ? "is-done" : state === "current" ? "is-current" : ""}`} aria-hidden="true">
                  {state === "done" ? <CheckIcon className="icon icon-sm" /> : state === "current" ? <DotIcon className="icon icon-sm" /> : <RingIcon className="icon icon-sm" />}
                </span>
                <h3 className="flex-1 text-[14.5px]">
                  {phase.name}
                  <span className="sr-only">{state === "done" ? " (done)" : state === "current" ? " (current)" : ""}</span>
                </h3>
                {phase.rangeLabel && <span className="text-xs whitespace-nowrap text-muted">{phase.rangeLabel}</span>}
              </div>
              {phase.milestones.length === 0 ? (
                <p className="milestone-row text-muted">No milestones in this phase yet.</p>
              ) : (
                <ul>
                  {phase.milestones.map((m) => (
                    <li key={m.id} className="milestone-row">
                      {canPlan ? (
                        <MilestoneToggle projectId={projectId} milestoneId={m.id} name={m.name} done={!!m.doneLabel} />
                      ) : (
                        <span className={`milestone-check ${m.doneLabel ? "is-done" : ""}`} aria-hidden="true">
                          {m.doneLabel && <CheckIcon className="icon h-[11px]! w-[11px]!" />}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        {m.name}
                        {m.doneLabel && !canPlan && <span className="sr-only"> (done)</span>}
                      </span>
                      <MilestoneDate milestone={m} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

// ---------- Tasks ----------

export async function TasksTab({ projectId, user, canPlan }: { projectId: string; user: User; canPlan: boolean }) {
  const where = { AND: [taskScope(user), { projectId }] };
  const select = {
    id: true,
    title: true,
    status: true,
    dueDate: true,
    assignee: { select: { name: true } },
  } as const;

  // Open work first, soonest due; then the most recently finished.
  const [open, done, openCount, doneCount] = await Promise.all([
    db.task.findMany({ where: { AND: [where, { status: { not: "DONE" } }] }, orderBy: { dueDate: "asc" }, take: LIST_LIMIT, select }),
    db.task.findMany({ where: { AND: [where, { status: "DONE" }] }, orderBy: { completedAt: { sort: "desc", nulls: "last" } }, take: 5, select }),
    db.task.count({ where: { AND: [where, { status: { not: "DONE" } }] } }),
    db.task.count({ where: { AND: [where, { status: "DONE" }] } }),
  ]);
  const addHref = `/tasks/new?project=${projectId}`;
  if (openCount + doneCount === 0) {
    return (
      <div className="card empty-state">
        <h3>No tasks yet</h3>
        <p className="text-sm">{canPlan ? "Give the first task to someone on the team." : "Tasks for this project will appear here once they're assigned."}</p>
        {canPlan && (
          <Link href={addHref} className="btn btn-primary btn-sm mt-4">
            New task
          </Link>
        )}
      </div>
    );
  }

  const now = new Date();
  const today = lagosToday(now).start;
  const tasks = [...open, ...done];

  return (
    <>
      <div className="mb-3 flex flex-wrap justify-end gap-2">
        <Link href={`/tasks?who=all&project=${projectId}`} className="btn btn-ghost btn-sm">
          All tasks for this project
        </Link>
        {canPlan && (
          <Link href={addHref} className="btn btn-secondary btn-sm">
            <PlusIcon className="icon icon-sm" />
            New task
          </Link>
        )}
      </div>
      <ul className="card p-0!">
        {tasks.map((t) => {
          const overdue = t.status !== "DONE" && t.dueDate < today;
          const days = overdue ? daysOverdue(t.dueDate, now) : 0;
          return (
            <PreviewRow
              key={t.id}
              href={`/tasks/${t.id}`}
              title={t.title}
              sub={`${t.assignee.name} · due ${formatDate(t.dueDate)}${overdue ? ` · ${days === 1 ? "1 day" : `${days} days`} overdue` : ""}`}
              right={
                <>
                  <StatusBadge meta={TASK_STATUS[t.status]} />
                  {overdue && <FlagBadge>Overdue</FlagBadge>}
                </>
              }
            />
          );
        })}
      </ul>
      <ListFooter
        text={`${openCount} open, ${doneCount} done${
          open.length < openCount || done.length < doneCount ? `. Showing the ${open.length} due soonest and ${done.length} most recently done.` : "."
        }`}
      />
    </>
  );
}

// ---------- Expenses ----------

export async function ExpensesTab({ projectId, user }: { projectId: string; user: User }) {
  const where = { AND: [expenseScope(user), { projectId }] };
  const [expenses, count] = await Promise.all([
    db.expense.findMany({
      where,
      orderBy: [{ spentOn: "desc" }, { createdAt: "desc" }],
      take: LIST_LIMIT,
      select: {
        id: true,
        description: true,
        amountKobo: true,
        status: true,
        spentOn: true,
        category: { select: { name: true } },
        submittedBy: { select: { name: true } },
      },
    }),
    db.expense.count({ where }),
  ]);
  if (count === 0) {
    return <Empty title="No expenses yet" body="Expenses logged against this project will appear here." />;
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap justify-end gap-2">
        <Link href={`/expenses?project=${projectId}`} className="btn btn-ghost btn-sm">
          All expenses for this project
        </Link>
      </div>
      <ul className="card p-0!">
        {expenses.map((e) => (
          <PreviewRow
            key={e.id}
            href={`/expenses/${e.id}`}
            title={e.description}
            sub={`${e.submittedBy.name} · ${e.category.name} · ${formatDate(e.spentOn)}`}
            right={
              <>
                <span className="dt-num text-sm">{formatNaira(e.amountKobo)}</span>
                <StatusBadge meta={EXPENSE_STATUS[e.status]} />
              </>
            }
          />
        ))}
      </ul>
      <ListFooter text={count > expenses.length ? `Showing the latest ${expenses.length} of ${count} expenses.` : countLabel(count, "expense")} />
    </>
  );
}

// ---------- Invoices ----------

export async function InvoicesTab({ projectId, user }: { projectId: string; user: User }) {
  const scope = invoiceScope(user);
  if (!scope) return null; // the page hides this tab for roles without invoice access
  const where = { AND: [scope, { projectId }] };
  const todayStart = lagosToday(new Date()).start;
  const canIssue = can.issueInvoice(user);

  const [invoices, count] = await Promise.all([
    db.invoice.findMany({
      where,
      orderBy: [{ issueDate: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
      take: LIST_LIMIT,
      select: {
        id: true,
        number: true,
        status: true,
        dueDate: true,
        vatRateBp: true,
        client: { select: { name: true } },
        lines: { select: { quantity: true, unitPriceKobo: true } },
        payments: { select: { amountKobo: true } },
      },
    }),
    db.invoice.count({ where }),
  ]);

  const actions = (
    <div className="mb-3 flex flex-wrap justify-end gap-2">
      {count > 0 && (
        <Link href={`/invoices?project=${projectId}`} className="btn btn-ghost btn-sm">All invoices for this project</Link>
      )}
      {canIssue && (
        <Link href={`/invoices/new?project=${projectId}`} className="btn btn-secondary btn-sm">
          <PlusIcon className="icon icon-sm" />
          New invoice
        </Link>
      )}
    </div>
  );

  if (count === 0) {
    return (
      <>
        {actions}
        <Empty title="No invoices yet" body="Invoices raised for this project will appear here." />
      </>
    );
  }

  return (
    <>
      {actions}
      <ul className="card p-0!">
        {invoices.map((inv) => {
          const { gross, paid } = invoiceFigures(inv);
          const status = effectiveStatus(inv, todayStart);
          const sub =
            status === "PAID"
              ? `${inv.client.name} · paid in full · ${formatNaira(gross)}`
              : status === "DRAFT" || status === "VOID"
                ? `${inv.client.name} · ${formatNaira(gross)}`
                : paid > 0n
                  ? `Due ${formatDate(inv.dueDate)} · ${formatNaira(paid)} paid of ${formatNaira(gross)}`
                  : `Due ${formatDate(inv.dueDate)} · ${formatNaira(gross)}`;
          return (
            <PreviewRow
              key={inv.id}
              href={`/invoices/${inv.id}`}
              title={isDraftNumber(inv.number) ? "Draft invoice" : inv.number}
              mono={!isDraftNumber(inv.number)}
              sub={sub}
              right={<StatusBadge meta={INVOICE_STATUS[status]} />}
            />
          );
        })}
      </ul>
      <ListFooter text={count > invoices.length ? `Showing the latest ${invoices.length} of ${count} invoices.` : countLabel(count, "invoice")} />
    </>
  );
}

// ---------- Shared bits ----------

function PreviewRow({ title, sub, right, mono = false, href }: { title: string; sub: string; right: React.ReactNode; mono?: boolean; href?: string }) {
  const body = (
    <>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={`truncate font-semibold ${mono ? "ds-mono text-[13px]" : "text-[13.5px]"}`}>{title}</span>
        <span className="text-xs text-muted">{sub}</span>
      </span>
      <span className="flex flex-none flex-wrap items-center justify-end gap-x-3 gap-y-1.5">{right}</span>
    </>
  );
  return href ? (
    <li className="border-t border-border first:border-t-0">
      <Link href={href} className="preview-row border-t-0! hover:bg-surface-2">{body}</Link>
    </li>
  ) : (
    <li className="preview-row">{body}</li>
  );
}

function ListFooter({ text }: { text: string }) {
  return <p className="mt-2.5 text-right text-xs text-muted">{text}</p>;
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="card empty-state">
      <h3>{title}</h3>
      <p className="text-sm">{body}</p>
    </div>
  );
}

const countLabel = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}.`;

export function TabSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-2.5">
      <div className="skeleton h-28" />
      <div className="skeleton h-20" />
    </div>
  );
}
