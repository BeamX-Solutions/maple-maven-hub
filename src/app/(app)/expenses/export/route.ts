import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPENSE_STATUS, ROLE_LABEL, toDateInput } from "@/lib/format";
import { koboToInput } from "@/lib/money";
import { expenseWhere, readExpenseFilters } from "../filters";

// CSV of the expense list (same filters), for accounts' own books: the brief swaps an accounting integration for this.
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  if (user.role !== "DIRECTOR" && user.role !== "ACCOUNTS") return new Response("Not allowed.", { status: 403 });

  const f = readExpenseFilters(Object.fromEntries(request.nextUrl.searchParams));
  const expenses = await db.expense.findMany({
    where: expenseWhere(user, f),
    orderBy: [{ spentOn: "asc" }, { createdAt: "asc" }],
    take: 20_000,
    include: {
      project: { select: { code: true, name: true, site: { select: { name: true } } } },
      category: { select: { name: true } },
      submittedBy: { select: { name: true } },
      approvals: { orderBy: { createdAt: "asc" }, include: { approver: { select: { name: true } } } },
    },
  });

  const header = ["Date spent", "Project code", "Project", "Site", "Category", "Description", "Amount (NGN)", "Status", "Logged by", "Logged on", "Decided by", "Decided on", "Note"];
  const rows = expenses.map((e) => {
    const last = e.approvals.at(-1);
    return [
      toDateInput(e.spentOn),
      e.project.code,
      e.project.name,
      e.project.site.name,
      e.category.name,
      e.description,
      koboToInput(e.amountKobo), // plain number, so spreadsheets can add it up
      EXPENSE_STATUS[e.status].label,
      e.submittedBy.name,
      toDateInput(e.createdAt),
      last ? `${last.approver.name} (${ROLE_LABEL[last.role]})` : "",
      last ? toDateInput(last.createdAt) : "",
      last?.note ?? "",
    ];
  });

  // BOM so Excel reads UTF-8 (₦, accents); CRLF line ends per RFC 4180.
  const csv = "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  const name = `expenses-${toDateInput(new Date())}.csv`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** Quote a CSV cell. Text starting with = + - @ gets a leading ' so a spreadsheet won't run it as a formula. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) || safe !== value ? `"${safe.replace(/"/g, '""')}"` : safe;
}
