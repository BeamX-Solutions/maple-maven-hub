import "server-only";
import { db } from "../db";
import { formatDate, lagosToday, PROJECT_STATUS, toDateInput } from "../format";
import { invoiceFigures, OPEN_STATUSES } from "../invoices";
import { formatNairaShort } from "../money";
import { notify } from "../notify";
import { approvedSpendByProject, budgetFigures } from "../projects";
import { contact, tally, type JobReport } from "./daily";

// Monday's summary email (Vercel Cron, 07:00 Lagos): directors get every live project by site, plus invoices;
// PMs get the projects they run. Covers the 7 days before today. Safe to re-run: one ref per week.

const DAY = 24 * 60 * 60 * 1000;

type ProjectStats = {
  id: string;
  code: string;
  name: string;
  status: keyof typeof PROJECT_STATUS;
  site: string;
  pmId: string;
  done: number;
  open: number;
  overdue: number;
  loggedKobo: bigint;
  awaiting: number;
  budgetPct: number;
  overBudget: boolean;
};

export async function runWeeklySummary(now = new Date()): Promise<JobReport> {
  const report: JobReport = { messages: 0, failed: 0, details: [] };
  const today = lagosToday(now);
  const weekStart = new Date(today.start.getTime() - 7 * DAY);
  const range = `${formatDate(weekStart)} to ${formatDate(new Date(today.start.getTime() - DAY))}`;

  const projects = await db.project.findMany({
    where: { status: { in: ["PLANNING", "ACTIVE", "ON_HOLD"] } },
    select: { id: true, code: true, name: true, status: true, budgetKobo: true, pmId: true, site: { select: { name: true } } },
    orderBy: [{ site: { name: "asc" } }, { code: "asc" }],
  });
  const ids = projects.map((p) => p.id);
  const [done, open, overdue, logged, awaiting, spent] = await Promise.all([
    db.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, status: "DONE", completedAt: { gte: weekStart, lt: today.start } }, _count: true }),
    db.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, status: { not: "DONE" } }, _count: true }),
    db.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, status: { not: "DONE" }, dueDate: { lt: today.start } }, _count: true }),
    db.expense.groupBy({
      by: ["projectId"],
      where: { projectId: { in: ids }, status: { not: "REJECTED" }, createdAt: { gte: weekStart, lt: today.start } },
      _sum: { amountKobo: true },
    }),
    db.expense.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, status: { in: ["SUBMITTED", "AWAITING_DIRECTOR"] } }, _count: true }),
    approvedSpendByProject(ids),
  ]);
  const count = (rows: { projectId: string; _count: number }[]) => new Map(rows.map((r) => [r.projectId, r._count]));
  const [doneBy, openBy, overdueBy, awaitingBy] = [count(done), count(open), count(overdue), count(awaiting)];
  const loggedBy = new Map(logged.map((r) => [r.projectId, r._sum.amountKobo ?? 0n]));

  const stats: ProjectStats[] = projects.map((p) => {
    const b = budgetFigures(p.budgetKobo, spent.get(p.id) ?? 0n);
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      status: p.status,
      site: p.site.name,
      pmId: p.pmId,
      done: doneBy.get(p.id) ?? 0,
      open: openBy.get(p.id) ?? 0,
      overdue: overdueBy.get(p.id) ?? 0,
      loggedKobo: loggedBy.get(p.id) ?? 0n,
      awaiting: awaitingBy.get(p.id) ?? 0,
      budgetPct: b.pct,
      overBudget: b.over,
    };
  });

  const ref = `week:${toDateInput(today.start)}`;
  const directors = await db.user.findMany({ where: { role: "DIRECTOR", active: true } });
  const invoiceLine = directors.length ? await invoiceSummary(today.start) : "";
  for (const d of directors) {
    tally(report, await notify("site.weekly_summary", contact(d), {
      subject: `Weekly summary: ${range}`,
      text: compose(d.name, range, stats, invoiceLine),
      ref,
    }));
  }

  const pms = await db.user.findMany({ where: { role: "PROJECT_MANAGER", active: true } });
  for (const pm of pms) {
    const mine = stats.filter((s) => s.pmId === pm.id);
    if (mine.length === 0) continue;
    tally(report, await notify("site.weekly_summary", contact(pm), {
      subject: `Your projects this week: ${range}`,
      text: compose(pm.name, range, mine, "", false),
      ref,
    }));
  }
  report.details.push(`${stats.length} live project(s), ${directors.length} director(s), ${pms.length} PM(s)`);
  return report;
}

async function invoiceSummary(todayStart: Date): Promise<string> {
  const open = await db.invoice.findMany({
    where: { status: { in: OPEN_STATUSES } },
    select: { dueDate: true, vatRateBp: true, lines: { select: { quantity: true, unitPriceKobo: true } }, payments: { select: { amountKobo: true } } },
  });
  let outstanding = 0n;
  let late = 0n;
  let lateCount = 0;
  for (const inv of open) {
    const { balance } = invoiceFigures(inv);
    outstanding += balance;
    if (inv.dueDate < todayStart) {
      late += balance;
      lateCount++;
    }
  }
  if (open.length === 0) return "INVOICES\nNothing outstanding.";
  return `INVOICES\n${open.length} unpaid, ${formatNairaShort(outstanding)} outstanding${lateCount ? `; ${lateCount} overdue, ${formatNairaShort(late)}` : ""}.\n${process.env.APP_URL ?? ""}/invoices?status=open`;
}

/** `showBudget` is false for PMs, who see what was spent but not the budget (as in the app). */
function compose(name: string, range: string, stats: ProjectStats[], invoiceLine: string, showBudget = true): string {
  const out = [`Hello ${name.split(" ")[0]},`, "", `Here is the week of ${range}.`, ""];
  if (stats.length === 0) out.push("No live projects.", "");
  const sites = [...new Set(stats.map((s) => s.site))];
  for (const site of sites) {
    out.push(site.toUpperCase());
    for (const s of stats.filter((x) => x.site === site)) {
      out.push(`${s.code} · ${s.name} (${PROJECT_STATUS[s.status].label})`);
      out.push(`  Tasks: ${s.done} done this week, ${s.open} open${s.overdue ? `, ${s.overdue} OVERDUE` : ""}`);
      out.push(
        `  Spend: ${formatNairaShort(s.loggedKobo)} logged this week${
          showBudget ? `, ${s.overBudget ? "OVER BUDGET" : `${Math.round(s.budgetPct)}% of budget used`}` : ""
        }${
          s.awaiting ? `, ${s.awaiting} awaiting approval` : ""
        }`,
      );
      out.push(`  ${process.env.APP_URL ?? ""}/projects/${s.id}`);
    }
    out.push("");
  }
  if (invoiceLine) out.push(invoiceLine, "");
  out.push("— Maple Maven Operations");
  return out.join("\n");
}
