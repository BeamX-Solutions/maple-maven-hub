import type { Expense, Prisma, Project, Role, User } from "@prisma/client";

// Access rules from the brief, enforced on the server for every request.
//   Director:  everything
//   PM:        projects they manage
//   Staff:     tasks assigned to them, expenses they logged
//   Accounts:  all expenses and invoices, read-only on plans and tasks

type Actor = Pick<User, "id" | "role">;

/** Prisma filter for the projects an actor may see. */
export function projectScope(actor: Actor): Prisma.ProjectWhereInput {
  switch (actor.role) {
    case "DIRECTOR":
    case "ACCOUNTS":
      return {};
    case "PROJECT_MANAGER":
      return { pmId: actor.id };
    case "SITE_STAFF":
      return { tasks: { some: { assigneeId: actor.id } } };
  }
}

export function taskScope(actor: Actor): Prisma.TaskWhereInput {
  switch (actor.role) {
    case "DIRECTOR":
    case "ACCOUNTS":
      return {};
    case "PROJECT_MANAGER":
      return { project: { pmId: actor.id } };
    case "SITE_STAFF":
      return { assigneeId: actor.id };
  }
}

export function expenseScope(actor: Actor): Prisma.ExpenseWhereInput {
  switch (actor.role) {
    case "DIRECTOR":
    case "ACCOUNTS":
      return {};
    case "PROJECT_MANAGER":
      return { project: { pmId: actor.id } };
    case "SITE_STAFF":
      return { submittedById: actor.id };
  }
}

export function invoiceScope(actor: Actor): Prisma.InvoiceWhereInput | null {
  switch (actor.role) {
    case "DIRECTOR":
    case "ACCOUNTS":
      return {};
    case "PROJECT_MANAGER":
      return { project: { pmId: actor.id } }; // can see and request, not issue
    case "SITE_STAFF":
      return null; // no access
  }
}

export const can = {
  createProject: (a: Actor) => a.role === "DIRECTOR",
  /** Budgets, what's left and "over budget" are for directors and accounts. PMs see what was spent, not the budget. */
  seeBudgets: (a: Actor) => a.role === "DIRECTOR" || a.role === "ACCOUNTS",
  manageUsers: (a: Actor) => a.role === "DIRECTOR",
  planProject: (a: Actor, p: Pick<Project, "pmId">) =>
    a.role === "DIRECTOR" || (a.role === "PROJECT_MANAGER" && p.pmId === a.id),
  assignTasks: (a: Actor, p: Pick<Project, "pmId">) => can.planProject(a, p),
  /** Status and photos: whoever plans the project, and the person doing the task. */
  workOnTask: (a: Actor, t: { assigneeId: string }, p: Pick<Project, "pmId">) => can.planProject(a, p) || t.assigneeId === a.id,
  /** Anyone who can see the task, except accounts (read-only on plans and tasks). */
  commentOnTask: (a: Actor) => a.role !== "ACCOUNTS",
  issueInvoice: (a: Actor) => a.role === "DIRECTOR" || a.role === "ACCOUNTS",
  recordPayment: (a: Actor) => a.role === "DIRECTOR" || a.role === "ACCOUNTS",
};

// ---------- Expense approval ----------
//   SUBMITTED --(PM of the project, or accounts)--> APPROVED, or AWAITING_DIRECTOR if above the limit
//   AWAITING_DIRECTOR --(director)--> APPROVED
//   any open state --(anyone allowed to approve it)--> REJECTED
// Nobody approves their own expense.

/**
 * Expenses waiting on this actor's decision, matching decideExpense: a director signs off AWAITING_DIRECTOR ones and
 * can also take first-line SUBMITTED ones; a PM (their projects) and accounts take SUBMITTED ones. Never their own.
 * Null for site staff, who approve nothing.
 */
export function awaitingDecisionBy(actor: Actor): Prisma.ExpenseWhereInput | null {
  const statuses: Expense["status"][] | null =
    actor.role === "DIRECTOR" ? ["AWAITING_DIRECTOR", "SUBMITTED"] : actor.role === "SITE_STAFF" ? null : ["SUBMITTED"];
  if (!statuses) return null;
  return { AND: [expenseScope(actor), { status: { in: statuses }, submittedById: { not: actor.id } }] };
}

export type ApprovalOutcome =
  | { ok: true; nextStatus: Expense["status"] }
  | { ok: false; reason: string };

export function decideExpense(
  actor: Actor,
  expense: Pick<Expense, "status" | "amountKobo" | "submittedById">,
  project: Pick<Project, "pmId">,
  decision: "APPROVED" | "REJECTED",
  directorLimitKobo: bigint,
): ApprovalOutcome {
  if (expense.submittedById === actor.id) return { ok: false, reason: "You cannot approve your own expense." };

  const isProjectPm = actor.role === "PROJECT_MANAGER" && project.pmId === actor.id;
  const firstLineRoles: Role[] = ["ACCOUNTS", "DIRECTOR"];

  if (expense.status === "SUBMITTED") {
    if (!isProjectPm && !firstLineRoles.includes(actor.role)) {
      return { ok: false, reason: "Only the project's PM, accounts or a director can approve this." };
    }
    if (decision === "REJECTED") return { ok: true, nextStatus: "REJECTED" };
    const needsDirector = expense.amountKobo > directorLimitKobo && actor.role !== "DIRECTOR";
    return { ok: true, nextStatus: needsDirector ? "AWAITING_DIRECTOR" : "APPROVED" };
  }

  if (expense.status === "AWAITING_DIRECTOR") {
    if (actor.role !== "DIRECTOR") return { ok: false, reason: "This expense needs a director's sign-off." };
    return { ok: true, nextStatus: decision === "APPROVED" ? "APPROVED" : "REJECTED" };
  }

  return { ok: false, reason: `This expense is already ${expense.status.toLowerCase()}.` };
}
