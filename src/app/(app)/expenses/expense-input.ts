// Reading and checking the log-expense form. Kept apart from actions.ts ("use server" files may only export
// async functions) so it can be imported and tested on its own.

import type { Prisma, User } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { lagosToday, parseDateInput } from "@/lib/format";
import { nairaToKobo } from "@/lib/money";
import { projectScope } from "@/lib/permissions";
import { objectInfo } from "@/lib/storage";

export type ExpenseFormValues = {
  projectId: string;
  categoryId: string;
  amount: string;
  spentOn: string;
  description: string;
  receiptPath: string;
  receiptName: string;
};
export type ExpenseFormErrors = Partial<Record<keyof ExpenseFormValues, string>>;
export type ExpenseInput = {
  projectId: string;
  categoryId: string;
  amountKobo: bigint;
  spentOn: Date;
  description: string;
  receipt: { path: string; name: string; mimeType: string; size: number };
};

const MAX_KOBO = 100_000_000_000n; // ₦1bn: anything above is a typo

/** Projects someone can log expenses against: open projects in their scope (site staff: projects they have tasks on). */
export function loggableProjects(actor: Pick<User, "id" | "role">): Prisma.ProjectWhereInput {
  return { AND: [projectScope(actor), { status: { notIn: ["COMPLETED", "CANCELLED"] } }] };
}

/** Receipts are uploaded before the expense exists, under the uploader's own folder. */
export const receiptPrefix = (userId: string) => `receipts/${userId}/`;

const schema = z.object({
  projectId: z.string().min(1, "Choose a project."),
  categoryId: z.string().min(1, "Choose a category."),
  amount: z.string().trim().min(1, "Enter the amount."),
  spentOn: z.string().min(1, "Choose the date."),
  description: z.string().trim().min(1, "Say what it was for.").max(500, "Keep it under 500 characters."),
  receiptPath: z.string().min(1, "Add a photo of the receipt."),
  receiptName: z.string(),
});

export function readExpenseValues(formData: FormData): ExpenseFormValues {
  const get = (key: string) => String(formData.get(key) ?? "");
  return {
    projectId: get("projectId"),
    categoryId: get("categoryId"),
    amount: get("amount"),
    spentOn: get("spentOn"),
    description: get("description"),
    receiptPath: get("receiptPath"),
    receiptName: get("receiptName"),
  };
}

export async function validateExpense(
  values: ExpenseFormValues,
  actor: Pick<User, "id" | "role">,
): Promise<{ data: ExpenseInput } | { errors: ExpenseFormErrors }> {
  const errors: ExpenseFormErrors = {};
  const result = schema.safeParse(values);
  if (!result.success) {
    for (const issue of result.error.issues) errors[issue.path[0] as keyof ExpenseFormValues] ??= issue.message;
  }

  let amountKobo = 0n;
  if (values.amount.trim()) {
    try {
      amountKobo = nairaToKobo(values.amount);
      if (amountKobo <= 0n) errors.amount = "The amount must be more than ₦0.";
      else if (amountKobo > MAX_KOBO) errors.amount = "That amount looks too large. Check the zeros.";
    } catch {
      errors.amount = "Enter an amount in naira, e.g. 180,000.";
    }
  }

  const spentOn = values.spentOn ? parseDateInput(values.spentOn) : null;
  if (values.spentOn && !spentOn) errors.spentOn = "That isn't a valid date.";
  else if (spentOn && spentOn >= lagosToday(new Date()).end) errors.spentOn = "The date can't be in the future.";

  const receiptOk = values.receiptPath.startsWith(receiptPrefix(actor.id)) && !values.receiptPath.includes("..");
  const [project, category, receipt] = await Promise.all([
    values.projectId ? db.project.findFirst({ where: { AND: [{ id: values.projectId }, loggableProjects(actor)] }, select: { id: true } }) : null,
    values.categoryId ? db.expenseCategory.findFirst({ where: { id: values.categoryId, active: true }, select: { id: true } }) : null,
    values.receiptPath && receiptOk ? objectInfo(values.receiptPath) : null,
  ]);
  if (values.projectId && !project) errors.projectId = "You can't log expenses on that project.";
  if (values.categoryId && !category) errors.categoryId = "That category isn't available. Choose another.";
  if (values.receiptPath && !receipt) errors.receiptPath = "The receipt photo didn't arrive. Add it again.";

  if (!result.success || Object.keys(errors).length > 0) return { errors };
  const d = result.data;
  return {
    data: {
      projectId: d.projectId,
      categoryId: d.categoryId,
      amountKobo,
      spentOn: spentOn!,
      description: d.description,
      receipt: { path: d.receiptPath, name: d.receiptName.slice(0, 200) || "receipt", mimeType: receipt!.mimeType, size: receipt!.size },
    },
  };
}
