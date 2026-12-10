import "server-only";
import { db } from "@/lib/db";
import { formatDate, formatDayMonth, formatMonthRange, lagosToday, toDateInput } from "@/lib/format";
import type { PhaseData } from "./planner";

/**
 * A project's phases in order, with milestones by due date, formatted for display in Lagos time.
 * The caller has already checked the project is in the user's scope.
 */
export async function loadPhases(projectId: string): Promise<PhaseData[]> {
  const phases = await db.phase.findMany({
    where: { projectId },
    orderBy: [{ order: "asc" }, { id: "asc" }],
    include: { milestones: { orderBy: [{ dueDate: "asc" }, { name: "asc" }] } },
  });
  const today = lagosToday(new Date()).start;
  return phases.map((p) => ({
    id: p.id,
    name: p.name,
    startDate: p.startDate ? toDateInput(p.startDate) : "",
    endDate: p.endDate ? toDateInput(p.endDate) : "",
    rangeLabel: formatMonthRange(p.startDate, p.endDate),
    milestones: p.milestones.map((m) => ({
      id: m.id,
      name: m.name,
      dueDate: toDateInput(m.dueDate),
      dueLabel: m.completedAt || m.dueDate >= today ? formatDate(m.dueDate) : formatDayMonth(m.dueDate),
      doneLabel: m.completedAt ? formatDate(m.completedAt) : null,
      overdue: !m.completedAt && m.dueDate < today,
    })),
  }));
}

/** Done when it has milestones and all are complete. The first phase that isn't done is the current one. */
export function phaseStates(phases: PhaseData[]): Map<string, "done" | "current" | "upcoming"> {
  const isDone = (p: PhaseData) => p.milestones.length > 0 && p.milestones.every((m) => m.doneLabel);
  const currentId = phases.find((p) => !isDone(p))?.id;
  return new Map(phases.map((p) => [p.id, isDone(p) ? "done" : p.id === currentId ? "current" : "upcoming"]));
}
