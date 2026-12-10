"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseDateInput } from "@/lib/format";
import { can, projectScope } from "@/lib/permissions";

// Planning a project's phases and milestones: a director, or the project's own PM (can.planProject).

export type PlanFormState = {
  ok?: boolean;
  error?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
  /** Bumped on every submit so the form re-mounts with the right values (React resets a form after its action). */
  attempt?: number;
};

async function authorize(projectId: string) {
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER"]);
  const project = await db.project.findFirst({ where: { AND: [{ id: projectId }, projectScope(user)] } });
  if (!project || !can.planProject(user, project)) return null;
  return project;
}

const NOT_ALLOWED = "You can't plan this project.";
const GONE = "That item no longer exists. The page has been refreshed.";

function readForm(formData: FormData, keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "").trim()]));
}

function failWith(prev: PlanFormState, values: Record<string, string>, s: Pick<PlanFormState, "error" | "errors">): PlanFormState {
  return { ...s, values, attempt: (prev.attempt ?? 0) + 1 };
}

function done(prev: PlanFormState): PlanFormState {
  refresh();
  return { ok: true, attempt: (prev.attempt ?? 0) + 1 };
}

// ---------- Phases ----------

const phaseName = z.string().min(1, "Give the phase a name.").max(80, "Keep the name under 80 characters.");

/** Add a phase (phaseId null) or edit one. Dates are optional; the end can't be before the start. */
export async function savePhase(
  projectId: string,
  phaseId: string | null,
  prev: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  const values = readForm(formData, ["name", "startDate", "endDate"]);
  const project = await authorize(projectId);
  if (!project) return failWith(prev, values, { error: NOT_ALLOWED });

  const errors: Record<string, string> = {};
  const name = phaseName.safeParse(values.name);
  if (!name.success) errors.name = name.error.issues[0].message;
  const startDate = values.startDate ? parseDateInput(values.startDate) : null;
  const endDate = values.endDate ? parseDateInput(values.endDate) : null;
  if (values.startDate && !startDate) errors.startDate = "That isn't a valid date.";
  if (values.endDate && !endDate) errors.endDate = "That isn't a valid date.";
  if (startDate && endDate && endDate < startDate) errors.endDate = "The end can't be before the start.";
  if (Object.keys(errors).length) return failWith(prev, values, { errors });

  const data = { name: values.name, startDate, endDate };
  if (phaseId) {
    const { count } = await db.phase.updateMany({ where: { id: phaseId, projectId }, data });
    if (count === 0) return failWith(prev, values, { error: GONE });
  } else {
    const last = await db.phase.aggregate({ where: { projectId }, _max: { order: true } });
    await db.phase.create({ data: { ...data, projectId, order: (last._max.order ?? 0) + 1 } });
  }
  return done(prev);
}

/** Delete a phase and its milestones. Tasks in it stay on the project, just without a phase. */
export async function deletePhase(projectId: string, phaseId: string): Promise<void> {
  if (!(await authorize(projectId))) return;
  await db.$transaction([
    db.task.updateMany({ where: { phaseId, projectId }, data: { phaseId: null } }),
    db.phase.deleteMany({ where: { id: phaseId, projectId } }), // milestones cascade
  ]);
  refresh();
}

/** Swap a phase with its neighbour above or below. */
export async function movePhase(projectId: string, phaseId: string, direction: "up" | "down"): Promise<void> {
  if (!(await authorize(projectId))) return;
  const phases = await db.phase.findMany({ where: { projectId }, orderBy: [{ order: "asc" }, { id: "asc" }], select: { id: true } });
  const i = phases.findIndex((p) => p.id === phaseId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= phases.length) return;
  [phases[i], phases[j]] = [phases[j], phases[i]];
  // Renumber 1..n while we're here, so gaps and ties left by deletes never confuse the order.
  await db.$transaction(phases.map((p, n) => db.phase.update({ where: { id: p.id }, data: { order: n + 1 } })));
  refresh();
}

// ---------- Milestones ----------

const milestoneName = z.string().min(1, "Name the milestone.").max(120, "Keep the name under 120 characters.");

/** Add a milestone to a phase (milestoneId null) or edit one. */
export async function saveMilestone(
  projectId: string,
  phaseId: string,
  milestoneId: string | null,
  prev: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  const values = readForm(formData, ["name", "dueDate"]);
  if (!(await authorize(projectId))) return failWith(prev, values, { error: NOT_ALLOWED });

  const errors: Record<string, string> = {};
  const name = milestoneName.safeParse(values.name);
  if (!name.success) errors.name = name.error.issues[0].message;
  const dueDate = values.dueDate ? parseDateInput(values.dueDate) : null;
  if (!values.dueDate) errors.dueDate = "Choose a due date.";
  else if (!dueDate) errors.dueDate = "That isn't a valid date.";
  if (Object.keys(errors).length) return failWith(prev, values, { errors });

  const phase = await db.phase.findFirst({ where: { id: phaseId, projectId }, select: { id: true } });
  if (!phase) return failWith(prev, values, { error: GONE });

  if (milestoneId) {
    const { count } = await db.milestone.updateMany({ where: { id: milestoneId, phaseId }, data: { name: values.name, dueDate: dueDate! } });
    if (count === 0) return failWith(prev, values, { error: GONE });
  } else {
    await db.milestone.create({ data: { phaseId, name: values.name, dueDate: dueDate! } });
  }
  return done(prev);
}

export async function deleteMilestone(projectId: string, milestoneId: string): Promise<void> {
  if (!(await authorize(projectId))) return;
  await db.milestone.deleteMany({ where: { id: milestoneId, phase: { projectId } } });
  refresh();
}

/** Tick a milestone done (stamped now) or undo it. */
export async function setMilestoneDone(projectId: string, milestoneId: string, isDone: boolean): Promise<void> {
  if (!(await authorize(projectId))) return;
  await db.milestone.updateMany({
    where: { id: milestoneId, phase: { projectId } },
    data: { completedAt: isDone ? new Date() : null },
  });
  refresh();
}
