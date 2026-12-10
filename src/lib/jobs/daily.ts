import "server-only";
import type { User } from "@prisma/client";
import { loadInvoicePdfData } from "@/app/(app)/invoices/pdf-data";
import { db } from "../db";
import { daysOverdue, formatDate, lagosToday, toDateInput } from "../format";
import { invoiceFigures, OPEN_STATUSES } from "../invoices";
import { tasksDueTomorrow, tasksOverdue } from "../messages";
import { formatNaira } from "../money";
import { notify, type Delivery } from "../notify";
import { renderInvoicePdf } from "../pdf/invoice-pdf";
import { invoiceClientReminders } from "../settings";

// The morning job (Vercel Cron, 07:00 Lagos). Safe to run twice: every send carries a ref for the day, and
// notify() skips anything already sent with the same ref.

const DAY = 24 * 60 * 60 * 1000;
const LIVE_PROJECT = { status: { in: ["PLANNING", "ACTIVE", "ON_HOLD"] as ("PLANNING" | "ACTIVE" | "ON_HOLD")[] } };
/** Days late on which overdue invoices are raised again. */
export const INVOICE_REMINDER_DAYS = [1, 7, 14, 30];

export type JobReport = { messages: number; failed: number; details: string[] };

type Person = Pick<User, "id" | "name" | "phone" | "email" | "active">;
type TaskRow = { id: string; title: string; assignee: Person; project: { code: string; pm: Person } };

export async function runDailyJob(now = new Date()): Promise<JobReport> {
  const report: JobReport = { messages: 0, failed: 0, details: [] };
  const today = lagosToday(now);
  const day = toDateInput(today.start);
  const tomorrow = { start: today.end, end: new Date(today.end.getTime() + DAY) };
  const yesterdayStart = new Date(today.start.getTime() - DAY);

  const taskSelect = {
    id: true,
    title: true,
    assignee: { select: { id: true, name: true, phone: true, email: true, active: true } },
    project: { select: { code: true, pm: { select: { id: true, name: true, phone: true, email: true, active: true } } } },
  } as const;
  const [dueTomorrow, newlyOverdue] = await Promise.all([
    db.task.findMany({
      where: { status: { not: "DONE" }, dueDate: { gte: tomorrow.start, lt: tomorrow.end }, project: LIVE_PROJECT },
      select: taskSelect,
      orderBy: { dueDate: "asc" },
    }),
    db.task.findMany({
      where: { status: { not: "DONE" }, dueDate: { gte: yesterdayStart, lt: today.start }, project: LIVE_PROJECT },
      select: taskSelect,
      orderBy: { dueDate: "asc" },
    }),
  ]);

  for (const [person, tasks, forPm] of byRecipient(dueTomorrow)) {
    tally(report, await notify("task.due_tomorrow", contact(person), {
      ...tasksDueTomorrow({ to: person.name, tasks, date: formatDate(tomorrow.start), forPm }),
      ref: `due:${day}`,
    }));
  }
  report.details.push(`${dueTomorrow.length} task(s) due tomorrow`);

  for (const [person, tasks, forPm] of byRecipient(newlyOverdue)) {
    tally(report, await notify("task.overdue", contact(person), { ...tasksOverdue({ to: person.name, tasks, forPm }), ref: `overdue:${day}` }));
  }
  report.details.push(`${newlyOverdue.length} task(s) newly overdue`);

  await overdueInvoices(now, today.start, day, report);
  return report;
}

/** One message per person: their own tasks, plus (for a PM) other people's tasks on the projects they run. */
function byRecipient(tasks: TaskRow[]): [Person, { title: string; projectCode: string; assignee?: string }[], boolean][] {
  const map = new Map<string, { person: Person; lines: { title: string; projectCode: string; assignee?: string }[]; forPm: boolean }>();
  const add = (person: Person, line: { title: string; projectCode: string; assignee?: string }, asPm: boolean) => {
    if (!person.active) return;
    const entry = map.get(person.id) ?? { person, lines: [], forPm: false };
    entry.lines.push(line);
    entry.forPm ||= asPm;
    map.set(person.id, entry);
  };
  for (const t of tasks) {
    add(t.assignee, { title: t.title, projectCode: t.project.code }, false);
    if (t.project.pm.id !== t.assignee.id) add(t.project.pm, { title: t.title, projectCode: t.project.code, assignee: t.assignee.name }, true);
  }
  return [...map.values()].map((e) => [e.person, e.lines, e.forPm]);
}

async function overdueInvoices(now: Date, todayStart: Date, day: string, report: JobReport) {
  const oldest = new Date(todayStart.getTime() - (Math.max(...INVOICE_REMINDER_DAYS) + 1) * DAY);
  const open = await db.invoice.findMany({
    where: { status: { in: OPEN_STATUSES }, dueDate: { gte: oldest, lt: todayStart } },
    include: {
      client: { select: { name: true, email: true } },
      project: { select: { code: true } },
      lines: { select: { quantity: true, unitPriceKobo: true } },
      payments: { select: { amountKobo: true } },
    },
    orderBy: { dueDate: "asc" },
  });
  const due = open
    .map((inv) => ({ inv, days: daysOverdue(inv.dueDate, now), balance: invoiceFigures(inv).balance }))
    .filter((x) => INVOICE_REMINDER_DAYS.includes(x.days) && x.balance > 0n);
  report.details.push(`${due.length} invoice(s) to chase`);
  if (due.length === 0) return;

  // Internal: accounts (or directors, if there's no one in accounts).
  let staff = await db.user.findMany({ where: { role: "ACCOUNTS", active: true } });
  if (staff.length === 0) staff = await db.user.findMany({ where: { role: "DIRECTOR", active: true } });
  const lines = due.map(
    ({ inv, days, balance }) =>
      `• ${inv.number}, ${inv.client.name} (${inv.project.code}): ${formatNaira(balance)} owed, ${days === 1 ? "1 day" : `${days} days`} late\n  ${process.env.APP_URL ?? ""}/invoices/${inv.id}`,
  );
  for (const person of staff) {
    tally(report, await notify("invoice.overdue", contact(person), {
      subject: due.length === 1 ? `Invoice overdue: ${due[0].inv.number}` : `${due.length} invoices to chase`,
      text: `Hello ${person.name.split(" ")[0]},\n\nThese invoices are overdue and still unpaid:\n${lines.join("\n")}\n\nRecord payments in the app as they come in.\n\n— Maple Maven Operations`,
      ref: `chase:${day}`,
    }));
  }

  // Clients: only when switched on in settings.
  if (!(await invoiceClientReminders())) return;
  for (const { inv, days } of due) {
    if (!inv.client.email) continue;
    const data = await loadInvoicePdfData(inv.id);
    if (!data) continue;
    const pdf = await renderInvoicePdf(data);
    tally(report, await notify("invoice.overdue", { email: inv.client.email }, {
      subject: `Reminder: invoice ${inv.number} is overdue`,
      text: [
        `Dear ${inv.client.name},`,
        "",
        `This is a friendly reminder that invoice ${inv.number} for ${data.project.code} · ${data.project.name} was due on ${formatDate(inv.dueDate)}.`,
        `Balance outstanding: ${formatNaira(data.totals.balance)}`,
        "",
        "A copy is attached. If you have already paid, thank you, and please ignore this message.",
        "",
        "Maple Maven Designs",
      ].join("\n"),
      attachments: [{ filename: `${inv.number}.pdf`, content: pdf, contentType: "application/pdf" }],
      ref: `client:${inv.id}:${days}`,
    }));
  }
}

export function contact(p: Pick<User, "id" | "phone" | "email">) {
  return { userId: p.id, phone: p.phone, email: p.email };
}

export function tally(report: JobReport, deliveries: Delivery[]) {
  for (const d of deliveries) {
    report.messages++;
    if (d.status === "FAILED") report.failed++;
  }
}
