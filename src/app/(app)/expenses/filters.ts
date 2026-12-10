import "server-only";
import type { ExpenseStatus, Prisma, User } from "@prisma/client";
import { EXPENSE_STATUS } from "@/lib/format";
import { awaitingDecisionBy, expenseScope } from "@/lib/permissions";

export type ExpenseFilters = { q: string; project: string; status: string; category: string; awaiting: boolean };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";

export function readExpenseFilters(params: Params): ExpenseFilters {
  const status = one(params.status);
  return {
    q: one(params.q),
    project: one(params.project),
    status: status in EXPENSE_STATUS ? status : "",
    category: one(params.category),
    awaiting: one(params.awaiting) === "1",
  };
}

/** The list's filters as a Prisma filter, always inside the user's expense scope. Shared by the page and the CSV export. */
export function expenseWhere(user: Pick<User, "id" | "role">, f: ExpenseFilters): Prisma.ExpenseWhereInput {
  const and: Prisma.ExpenseWhereInput[] = [expenseScope(user)];
  if (f.awaiting) and.push(awaitingDecisionBy(user) ?? { id: "none" });
  if (f.q) and.push({ description: { contains: f.q, mode: "insensitive" } });
  if (f.project) and.push({ projectId: f.project });
  if (f.status) and.push({ status: f.status as ExpenseStatus });
  if (f.category) and.push({ categoryId: f.category });
  return { AND: and };
}

export function filtersToQuery(f: ExpenseFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.project) p.set("project", f.project);
  if (f.status) p.set("status", f.status);
  if (f.category) p.set("category", f.category);
  if (f.awaiting) p.set("awaiting", "1");
  const s = p.toString();
  return s ? `?${s}` : "";
}
