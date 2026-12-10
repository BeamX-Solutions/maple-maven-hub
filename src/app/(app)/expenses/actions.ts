"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { User } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatNaira } from "@/lib/money";
import { expenseDecided, expenseSubmitted } from "@/lib/messages";
import { notify } from "@/lib/notify";
import { decideExpense, expenseScope } from "@/lib/permissions";
import { directorLimitKobo } from "@/lib/settings";
import { createUploadTicket, removeObjects, type UploadTicket } from "@/lib/storage";
import { readExpenseValues, receiptPrefix, validateExpense, type ExpenseFormErrors, type ExpenseFormValues } from "./expense-input";

export type ExpenseFormState = {
  errors?: ExpenseFormErrors;
  formError?: string;
  values?: ExpenseFormValues;
  attempt?: number;
};

// ---------- Log ----------

/** One-time upload URL for a receipt photo, under the uploader's own folder (the expense doesn't exist yet). */
export async function startReceiptUpload(meta: { mimeType: string; sizeBytes: number }): Promise<UploadTicket> {
  const user = await requireUser();
  return createUploadTicket(receiptPrefix(user.id), meta.mimeType, meta.sizeBytes);
}

export async function logExpense(prev: ExpenseFormState, formData: FormData): Promise<ExpenseFormState> {
  const user = await requireUser();
  const values = readExpenseValues(formData);
  const result = await validateExpense(values, user);
  if ("errors" in result) return { errors: result.errors, values, attempt: (prev.attempt ?? 0) + 1 };
  const e = result.data;

  const expense = await db.expense.create({
    data: {
      projectId: e.projectId,
      categoryId: e.categoryId,
      amountKobo: e.amountKobo,
      spentOn: e.spentOn,
      description: e.description,
      submittedById: user.id,
      receipts: {
        create: { storagePath: e.receipt.path, fileName: e.receipt.name, mimeType: e.receipt.mimeType, sizeBytes: e.receipt.size, uploadedById: user.id },
      },
    },
    select: { id: true },
  });
  notifySubmitted(expense.id);
  redirect(`/expenses/${expense.id}?logged=1`);
}

/** Tell the project's PM a new expense is waiting (accounts see it in their list), after the response is sent. */
function notifySubmitted(expenseId: string) {
  after(async () => {
    const e = await db.expense.findUnique({
      where: { id: expenseId },
      include: { submittedBy: true, project: { include: { pm: true } } },
    });
    if (!e || e.project.pm.id === e.submittedById || !e.project.pm.active) return;
    await notify(
      "expense.submitted",
      { userId: e.project.pm.id, phone: e.project.pm.phone, email: e.project.pm.email },
      expenseSubmitted({
        to: e.project.pm.name,
        amount: formatNaira(e.amountKobo),
        projectCode: e.project.code,
        description: e.description,
        by: e.submittedBy.name,
        expenseId: e.id,
        directorSignOff: false,
      }),
    );
  });
}

// ---------- Decide ----------

export type DecisionState = { error?: string; noteError?: string };

/**
 * Approve or reject, following decideExpense. The status update only applies if the expense is still in the state
 * the decision was made on, so two people deciding at the same moment can't both go through.
 */
export async function decide(
  expenseId: string,
  decision: "APPROVED" | "REJECTED",
  _prev: DecisionState,
  formData: FormData,
): Promise<DecisionState> {
  const user = await requireUser();
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  if (decision === "REJECTED" && !note) return { noteError: "A rejection always needs a note." };

  const expense = await db.expense.findFirst({
    where: { AND: [{ id: expenseId }, expenseScope(user)] },
    include: { project: { select: { pmId: true } } },
  });
  if (!expense) return { error: "This expense wasn't found." };

  const outcome = decideExpense(user, expense, expense.project, decision, await directorLimitKobo());
  if (!outcome.ok) return { error: outcome.reason };

  const applied = await db.$transaction(async (tx) => {
    const { count } = await tx.expense.updateMany({
      where: { id: expense.id, status: expense.status },
      data: { status: outcome.nextStatus },
    });
    if (count === 0) return false;
    await tx.expenseApproval.create({
      data: { expenseId: expense.id, approverId: user.id, role: user.role, decision, note: note || null },
    });
    return true;
  });
  if (!applied) return { error: "Someone else decided this a moment ago. The page has been refreshed." };

  notifyDecided(expense.id, outcome.nextStatus, user);
  refresh();
  return {};
}

function notifyDecided(expenseId: string, status: string, by: Pick<User, "name">) {
  after(async () => {
    const e = await db.expense.findUnique({
      where: { id: expenseId },
      include: { submittedBy: true, project: { select: { code: true } }, approvals: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (!e) return;
    const amount = formatNaira(e.amountKobo);
    if (status === "AWAITING_DIRECTOR") {
      // Over the limit: every active director is asked to sign off.
      const directors = await db.user.findMany({ where: { role: "DIRECTOR", active: true, id: { not: e.submittedById } } });
      for (const d of directors) {
        await notify(
          "expense.submitted",
          { userId: d.id, phone: d.phone, email: d.email },
          expenseSubmitted({
            to: d.name,
            amount,
            projectCode: e.project.code,
            description: e.description,
            by: e.submittedBy.name,
            expenseId: e.id,
            directorSignOff: true,
          }),
        );
      }
      return;
    }
    if (!e.submittedBy.active) return;
    await notify(
      "expense.decided",
      { userId: e.submittedBy.id, phone: e.submittedBy.phone, email: e.submittedBy.email },
      expenseDecided({
        to: e.submittedBy.name,
        amount,
        projectCode: e.project.code,
        description: e.description,
        verdict: status === "APPROVED" ? "approved" : "rejected",
        by: by.name,
        note: e.approvals[0]?.note ?? null,
        expenseId: e.id,
      }),
    );
  });
}

// ---------- Withdraw ----------

/** The person who logged it can take it back while nobody has acted on it yet (a typo, a duplicate). */
export async function withdrawExpense(expenseId: string): Promise<void> {
  const user = await requireUser();
  const expense = await db.expense.findFirst({
    where: { id: expenseId, submittedById: user.id, status: "SUBMITTED", approvals: { none: {} } },
    include: { receipts: { select: { storagePath: true } } },
  });
  if (!expense) return;
  await db.expense.delete({ where: { id: expense.id } }); // receipt rows cascade
  await removeObjects(expense.receipts.map((r) => r.storagePath));
  redirect("/expenses?withdrawn=1");
}
