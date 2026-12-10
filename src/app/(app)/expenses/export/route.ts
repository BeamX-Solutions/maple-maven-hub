import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPENSE_STATUS, ROLE_LABEL, toDateInput } from "@/lib/format";
import { csvResponse } from "@/lib/csv";
import { koboToInput } from "@/lib/money";
import { expenseWhere, readExpenseFilters } from "../filters";

// CSV of the expense list, with the same filters as the page.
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

  return csvResponse(`expenses-${toDateInput(new Date())}.csv`, [header, ...rows]);
}
