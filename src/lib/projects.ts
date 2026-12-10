import { db } from "./db";

/**
 * Approved spend per project, in kobo. Only APPROVED expenses count against a budget.
 * Callers pass ids they already fetched through projectScope, so this needs no scope of its own.
 */
export async function approvedSpendByProject(projectIds: string[]): Promise<Map<string, bigint>> {
  if (projectIds.length === 0) return new Map();
  const rows = await db.expense.groupBy({
    by: ["projectId"],
    where: { status: "APPROVED", projectId: { in: projectIds } },
    _sum: { amountKobo: true },
  });
  return new Map(rows.map((r) => [r.projectId, r._sum.amountKobo ?? 0n]));
}

/** Budget figures for a project: what's left, whether it's over, and how full the bar is. */
export function budgetFigures(budget: bigint, spent: bigint) {
  const remaining = budget - spent;
  const over = remaining < 0n;
  const pct = budget > 0n ? Math.min(100, Number((spent * 1000n) / budget) / 10) : spent > 0n ? 100 : 0;
  return { remaining, over, pct };
}
