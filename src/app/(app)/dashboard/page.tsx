import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma, User } from "@prisma/client";
import { FlagBadge, StatusBadge } from "@/components/status-badge";
import { AlertIcon, CheckIcon, FolderIcon } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysOverdue, EXPENSE_STATUS, formatDate, lagosToday, PROJECT_STATUS, TASK_STATUS } from "@/lib/format";
import { formatNairaShort } from "@/lib/money";
import { invoiceFigures, OPEN_STATUSES } from "@/lib/invoices";
import { awaitingDecisionBy, can, invoiceScope, projectScope, taskScope } from "@/lib/permissions";
import { approvedSpendByProject, budgetFigures } from "@/lib/projects";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  return user.role === "SITE_STAFF" ? <StaffDashboard user={user} /> : <OfficeDashboard user={user} />;
}

// ---------- Directors, PMs and accounts: everything in their scope, grouped by site ----------

async function OfficeDashboard({ user }: { user: User }) {
  const today = lagosToday(new Date());

  const overdueWhere: Prisma.TaskWhereInput = {
    AND: [taskScope(user), { status: { not: "DONE" }, dueDate: { lt: today.start } }],
  };
  const awaitingWhere: Prisma.ExpenseWhereInput = awaitingDecisionBy(user) ?? { id: "none" };
  // Overdue invoices are for whoever chases payment: directors and accounts.
  const lateInvoiceWhere: Prisma.InvoiceWhereInput = can.recordPayment(user)
    ? { AND: [invoiceScope(user) ?? { id: "none" }, { status: { in: OPEN_STATUSES }, dueDate: { lt: today.start } }] }
    : { id: "none" };

  const [projects, overdueCount, overdueTasks, awaitingCount, awaiting, lateInvoiceCount, lateInvoices] = await Promise.all([
    db.project.findMany({
      where: projectScope(user),
      include: {
        site: { select: { name: true } },
        pm: { select: { name: true } },
        _count: { select: { tasks: { where: { status: { not: "DONE" }, dueDate: { lt: today.start } } } } },
      },
      orderBy: [{ site: { name: "asc" } }, { name: "asc" }],
    }),
    db.task.count({ where: overdueWhere }),
    db.task.findMany({
      where: overdueWhere,
      orderBy: { dueDate: "asc" },
      take: 5,
      select: { id: true, title: true, dueDate: true, project: { select: { code: true } }, assignee: { select: { name: true } } },
    }),
    db.expense.count({ where: awaitingWhere }),
    db.expense.findMany({
      where: awaitingWhere,
      orderBy: { createdAt: "asc" },
      take: 5,
      select: {
        id: true,
        description: true,
        amountKobo: true,
        status: true,
        project: { select: { code: true } },
        submittedBy: { select: { name: true } },
      },
    }),
    db.invoice.count({ where: lateInvoiceWhere }),
    db.invoice.findMany({
      where: lateInvoiceWhere,
      orderBy: { dueDate: "asc" },
      take: 5,
      select: {
        id: true,
        number: true,
        dueDate: true,
        vatRateBp: true,
        client: { select: { name: true } },
        project: { select: { code: true } },
        lines: { select: { quantity: true, unitPriceKobo: true } },
        payments: { select: { amountKobo: true } },
      },
    }),
  ]);

  const spentBy = await approvedSpendByProject(projects.map((p) => p.id));

  const showBudget = can.seeBudgets(user);
  const activeCount = projects.filter((p) => p.status === "ACTIVE").length;
  const budgetCommitted = projects.filter((p) => p.status !== "CANCELLED").reduce((sum, p) => sum + p.budgetKobo, 0n);
  const approvedSpend = [...spentBy.values()].reduce((sum, v) => sum + v, 0n);

  const bySite = new Map<string, typeof projects>();
  for (const p of projects) bySite.set(p.site.name, [...(bySite.get(p.site.name) ?? []), p]);

  const now = new Date();
  const attentionCount = awaitingCount + lateInvoiceCount + overdueCount;
  const shown = awaiting.length + lateInvoices.length + overdueTasks.length;

  return (
    <>
      <div className={`mb-6.5 grid grid-cols-2 gap-3 ${showBudget ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
        <StatTile value={String(activeCount)} label="Active projects" />
        <StatTile value={String(overdueCount)} label="Overdue tasks" warn={overdueCount > 0} />
        {showBudget && <StatTile value={formatNairaShort(budgetCommitted)} label="Budget committed" />}
        <StatTile value={formatNairaShort(approvedSpend)} label="Approved spend" />
      </div>

      <section className="card mb-7">
        <div className="mb-3.5 flex items-center justify-between">
          <h2 className="text-[15.5px]">Needs your attention</h2>
          <span className="text-xs text-muted">{attentionCount === 1 ? "1 item" : `${attentionCount} items`}</span>
        </div>
        {attentionCount === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <CheckIcon className="icon icon-sm text-green-fg" />
            Nothing waiting on you, and nothing overdue.
          </p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {awaiting.map((e) => (
              <AttentionRow
                key={e.id}
                href={`/expenses/${e.id}`}
                title={`Approve expense: ${e.description}`}
                sub={`${e.project.code} · ${formatNairaShort(e.amountKobo)} · logged by ${e.submittedBy.name}`}
                badge={<StatusBadge meta={e.status === "AWAITING_DIRECTOR" ? EXPENSE_STATUS.AWAITING_DIRECTOR : { label: "Awaiting you", tone: "amber" }} />}
              />
            ))}
            {lateInvoices.map((inv) => {
              const days = daysOverdue(inv.dueDate, now);
              return (
                <AttentionRow
                  key={inv.id}
                  href={`/invoices/${inv.id}`}
                  title={`Chase payment: ${inv.number}`}
                  sub={`${inv.project.code} · ${inv.client.name} · ${formatNairaShort(invoiceFigures(inv).balance)} owed · ${days === 1 ? "1 day" : `${days} days`} late`}
                  badge={<span className="badge badge-red">Overdue</span>}
                />
              );
            })}
            {overdueTasks.map((t) => {
              const days = daysOverdue(t.dueDate, now);
              return (
                <AttentionRow
                  key={t.id}
                  href={`/tasks/${t.id}`}
                  title={t.title}
                  sub={`${t.project.code} · ${t.assignee.name} · ${days === 1 ? "1 day" : `${days} days`} overdue`}
                  badge={<span className="badge badge-red">Overdue</span>}
                />
              );
            })}
            {attentionCount > shown && (
              <li className="text-xs text-muted">
                Showing the oldest {shown} of {attentionCount}.
              </li>
            )}
          </ul>
        )}
      </section>

      <h2 className="mb-1 text-base">Projects by site</h2>

      {projects.length === 0 ? (
        <div className="card mt-3 px-5 py-12 text-center text-muted">
          <FolderIcon className="icon icon-lg mx-auto mb-3" />
          <h3 className="mb-1.5 text-[15px] text-fg">No projects yet</h3>
          <p className="text-sm">
            {user.role === "PROJECT_MANAGER"
              ? "Projects you manage will appear here once a director creates them."
              : "Projects appear here, grouped by site, once a director creates them."}
          </p>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-7">
        {[...bySite].map(([site, siteProjects]) => (
          <section key={site}>
            <div className="mb-2.5 flex items-baseline gap-2.5">
              <h3 className="text-[15.5px]">{site}</h3>
              <span className="text-[12.5px] text-muted">
                {siteProjects.length === 1 ? "1 project" : `${siteProjects.length} projects`}
              </span>
            </div>
            <ul className="flex flex-col gap-2.5">
              {siteProjects.map((p) => (
                <ProjectRow
                  key={p.id}
                  id={p.id}
                  code={p.code}
                  name={p.name}
                  pm={p.pm.name}
                  status={p.status}
                  overdue={p._count.tasks}
                  budget={showBudget ? p.budgetKobo : null}
                  spent={spentBy.get(p.id) ?? 0n}
                />
              ))}
            </ul>
          </section>
        ))}
        </div>
      )}
    </>
  );
}

function StatTile({ value, label, warn = false }: { value: string; label: string; warn?: boolean }) {
  return (
    <div className="card card-pad-sm">
      <div className={`stat-num ${warn ? "text-red-fg" : ""}`}>{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function AttentionRow({ title, sub, badge, href }: { title: string; sub: string; badge: React.ReactNode; href?: string }) {
  const body = (
    <>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[13.5px] font-semibold">{title}</span>
        <span className="truncate text-xs text-muted">{sub}</span>
      </span>
      <span className="flex-none">{badge}</span>
    </>
  );
  const cls = "flex items-center justify-between gap-3 rounded-md border border-border p-3";
  return <li>{href ? <Link href={href} className={`${cls} card-interactive`}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
}

function ProjectRow(p: {
  id: string;
  code: string;
  name: string;
  pm: string;
  status: keyof typeof PROJECT_STATUS;
  overdue: number;
  /** Null for people who don't see budgets (PMs): the row shows spend only. */
  budget: bigint | null;
  spent: bigint;
}) {
  const { remaining, over, pct } = budgetFigures(p.budget ?? 0n, p.spent);
  const showBudget = p.budget !== null;

  return (
    <li>
    <Link
      href={`/projects/${p.id}`}
      className="card-interactive grid grid-cols-1 gap-2.5 rounded-lg border border-border bg-surface p-3.5 md:grid-cols-[1.6fr_1fr_auto] md:items-center"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="ds-mono text-[11.5px] text-muted">{p.code}</span>
          <span className="truncate text-[14.5px] font-semibold">{p.name}</span>
          <span className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[12.5px] text-muted">
            <span>PM: {p.pm}</span>
            <span className={p.overdue > 0 ? "font-semibold text-red-fg" : ""}>
              {p.overdue === 1 ? "1 overdue task" : `${p.overdue} overdue tasks`}
            </span>
          </span>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          <StatusBadge meta={PROJECT_STATUS[p.status]} />
          {showBudget && over && <FlagBadge>Over budget</FlagBadge>}
        </div>
      </div>
      {showBudget ? (
        <div className={`budget-bar ${over ? "is-over" : ""}`} role="img" aria-label={`${Math.round(pct)}% of budget spent`}>
          <span style={{ width: `${over ? 100 : pct}%` }} />
        </div>
      ) : (
        <span className="hidden md:block" />
      )}
      <dl className="grid grid-cols-3 gap-2 md:grid-cols-[repeat(3,110px)]">
        {showBudget && <Figure label="Budget" value={formatNairaShort(p.budget!)} />}
        <Figure label="Spent" value={formatNairaShort(p.spent)} />
        {showBudget && <Figure label={over ? "Over by" : "Remaining"} value={formatNairaShort(over ? -remaining : remaining)} warn={over} />}
      </dl>
    </Link>
    </li>
  );
}

function Figure({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className={`ds-mono text-sm font-semibold ${warn ? "text-red-fg" : ""}`}>{value}</dd>
    </div>
  );
}

// ---------- Site staff: just their tasks due today and overdue ----------

async function StaffDashboard({ user }: { user: User }) {
  const now = new Date();
  const today = lagosToday(now);

  const tasks = await db.task.findMany({
    where: { assigneeId: user.id, status: { not: "DONE" }, dueDate: { lt: today.end } },
    orderBy: { dueDate: "asc" },
    select: { id: true, title: true, status: true, dueDate: true, project: { select: { code: true, name: true } } },
  });
  const overdue = tasks.filter((t) => t.dueDate < today.start);
  const dueToday = tasks.filter((t) => t.dueDate >= today.start);

  return (
    <>
      <p className="mb-5 text-sm text-muted">{formatDate(now)}</p>
      {tasks.length === 0 ? (
        <div className="card px-5 py-12 text-center text-muted">
          <CheckIcon className="icon icon-lg mx-auto mb-3 text-green-fg" />
          <h3 className="mb-1.5 text-[15px] text-fg">Nothing due today</h3>
          <p className="text-sm">You have no overdue tasks. New tasks will also arrive by WhatsApp.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-7">
          {overdue.length > 0 && (
            <TaskGroup title="Overdue" icon={<AlertIcon className="icon icon-sm text-red-fg" />}>
              {overdue.map((t) => {
                const days = daysOverdue(t.dueDate, now);
                return (
                  <StaffTaskRow
                    key={t.id}
                    id={t.id}
                    title={t.title}
                    sub={`${t.project.code} · ${t.project.name}`}
                    status={t.status}
                    flag={`${days === 1 ? "1 day" : `${days} days`} overdue`}
                  />
                );
              })}
            </TaskGroup>
          )}
          {dueToday.length > 0 && (
            <TaskGroup title="Due today">
              {dueToday.map((t) => (
                <StaffTaskRow key={t.id} id={t.id} title={t.title} sub={`${t.project.code} · ${t.project.name}`} status={t.status} />
              ))}
            </TaskGroup>
          )}
        </div>
      )}
    </>
  );
}

function TaskGroup({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 flex items-center gap-2 text-[15.5px]">
        {icon}
        {title}
      </h2>
      <ul className="flex flex-col gap-2.5">{children}</ul>
    </section>
  );
}

function StaffTaskRow(t: { id: string; title: string; sub: string; status: keyof typeof TASK_STATUS; flag?: string }) {
  return (
    <li>
    <Link href={`/tasks/${t.id}`} className="card-interactive flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3.5">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[14.5px] font-semibold">{t.title}</span>
        <span className="truncate text-[12.5px] text-muted">{t.sub}</span>
      </span>
      <span className="flex flex-none flex-col items-end gap-1.5">
        <StatusBadge meta={TASK_STATUS[t.status]} />
        {t.flag && <FlagBadge>{t.flag}</FlagBadge>}
      </span>
    </Link>
    </li>
  );
}
