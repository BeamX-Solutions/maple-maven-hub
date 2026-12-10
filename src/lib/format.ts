import type { ExpenseStatus, InvoiceStatus, ProjectStatus, Role, TaskStatus } from "@prisma/client";

// Every date and time is shown in West Africa Time. Lagos is UTC+1 all year (no daylight saving).
const TZ = "Africa/Lagos";
const LAGOS_OFFSET_MS = 60 * 60 * 1000;

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });
const dayMonthFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: TZ });

/** 25 Jan 2027 */
export function formatDate(d: Date): string {
  return dateFmt.format(d);
}

const dateTimeFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ,
});

/** 25 Jan 2027, 14:05 (WAT) */
export function formatDateTime(d: Date): string {
  return dateTimeFmt.format(d);
}

/** 25 Jan, for dates in the current year where the year is noise. */
export function formatDayMonth(d: Date): string {
  return dayMonthFmt.format(d);
}

const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: TZ });
const monthYearFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: TZ });
const lagosYear = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: TZ }).format(d));

/** A phase's span: "Jan – Mar 2026", or "Nov 2026 – Jun 2027" across years. Empty if neither date is set. */
export function formatMonthRange(start: Date | null, end: Date | null): string {
  if (start && end) {
    const sameYear = lagosYear(start) === lagosYear(end);
    return `${sameYear ? monthFmt.format(start) : monthYearFmt.format(start)} – ${monthYearFmt.format(end)}`;
  }
  if (start) return `From ${monthYearFmt.format(start)}`;
  if (end) return `Until ${monthYearFmt.format(end)}`;
  return "";
}

/** A date as an <input type="date"> value (YYYY-MM-DD), read in Lagos time. */
export function toDateInput(d: Date): string {
  return new Date(d.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

/** An <input type="date"> value as midnight in Lagos. Null if it isn't a real calendar date. */
export function parseDateInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00+01:00`);
  return Number.isNaN(d.getTime()) || toDateInput(d) !== value ? null : d;
}

/** Start of today and start of tomorrow, in Lagos time, as UTC instants for database queries. */
export function lagosToday(now: Date): { start: Date; end: Date } {
  const lagos = new Date(now.getTime() + LAGOS_OFFSET_MS);
  const midnightUtc = Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate());
  const start = new Date(midnightUtc - LAGOS_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

/** Whole days a due date is past, counted in Lagos calendar days ("2 days overdue"). */
export function daysOverdue(due: Date, now: Date): number {
  const today = lagosToday(now).start.getTime();
  const dueDay = lagosToday(due).start.getTime();
  return Math.max(0, Math.round((today - dueDay) / (24 * 60 * 60 * 1000)));
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export const ROLE_LABEL: Record<Role, string> = {
  DIRECTOR: "Director",
  PROJECT_MANAGER: "Project manager",
  SITE_STAFF: "Site staff",
  ACCOUNTS: "Accounts",
};

/** What each role can do, as shown when choosing one (brief, section 3). */
export const ROLE_HELP: Record<Role, string> = {
  DIRECTOR: "Everything, on every site. Signs off large expenses and manages people.",
  PROJECT_MANAGER: "Plans and runs the projects they manage, and approves their expenses.",
  SITE_STAFF: "Sees the tasks given to them and logs their own expenses.",
  ACCOUNTS: "All expenses and invoices. Approves expenses and records payments.",
};

// ---------- Status badges ----------
// One colour system across the product (style guide):
//   grey = not started, blue = in progress, amber = waiting / at risk, red = problem, green = done.

export type BadgeTone = "grey" | "blue" | "amber" | "red" | "green";
export type StatusMeta = { label: string; tone: BadgeTone };

export const PROJECT_STATUS: Record<ProjectStatus, StatusMeta> = {
  PLANNING: { label: "Planning", tone: "grey" },
  ACTIVE: { label: "Active", tone: "blue" },
  ON_HOLD: { label: "On hold", tone: "amber" },
  COMPLETED: { label: "Completed", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "red" },
};

export const TASK_STATUS: Record<TaskStatus, StatusMeta> = {
  TODO: { label: "To do", tone: "grey" },
  IN_PROGRESS: { label: "In progress", tone: "blue" },
  BLOCKED: { label: "Blocked", tone: "red" },
  DONE: { label: "Done", tone: "green" },
};

export const EXPENSE_STATUS: Record<ExpenseStatus, StatusMeta> = {
  SUBMITTED: { label: "Submitted", tone: "blue" },
  AWAITING_DIRECTOR: { label: "Awaiting director", tone: "amber" },
  APPROVED: { label: "Approved", tone: "green" },
  REJECTED: { label: "Rejected", tone: "red" },
};

export const INVOICE_STATUS: Record<InvoiceStatus, StatusMeta> = {
  DRAFT: { label: "Draft", tone: "grey" },
  SENT: { label: "Sent", tone: "blue" },
  PART_PAID: { label: "Part-paid", tone: "amber" },
  PAID: { label: "Paid", tone: "green" },
  OVERDUE: { label: "Overdue", tone: "red" },
  VOID: { label: "Void", tone: "grey" },
};
