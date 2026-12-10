// Reading and checking the task form. Kept apart from actions.ts ("use server" files may only export
// async functions) so it can be imported and tested on its own.

import type { User } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { parseDateInput } from "@/lib/format";
import { can, projectScope } from "@/lib/permissions";

export type TaskFormValues = {
  projectId: string;
  phaseId: string;
  title: string;
  description: string;
  assigneeId: string;
  dueDate: string;
};
export type TaskFormErrors = Partial<Record<keyof TaskFormValues, string>>;
export type TaskInput = {
  projectId: string;
  phaseId: string | null;
  title: string;
  description: string | null;
  assigneeId: string;
  dueDate: Date;
};

const schema = z.object({
  projectId: z.string().min(1, "Choose a project."),
  phaseId: z.string(),
  title: z.string().trim().min(1, "Say what needs doing.").max(160, "Keep the title under 160 characters."),
  description: z.string().trim().max(5000, "Keep the details under 5,000 characters."),
  assigneeId: z.string().min(1, "Choose who will do it."),
  dueDate: z.string().min(1, "Choose a due date."),
});

export function readTaskValues(formData: FormData): TaskFormValues {
  const get = (key: string) => String(formData.get(key) ?? "");
  return {
    projectId: get("projectId"),
    phaseId: get("phaseId"),
    title: get("title"),
    description: get("description"),
    assigneeId: get("assigneeId"),
    dueDate: get("dueDate"),
  };
}

/** Validates the form. The project must be one the actor plans; the phase must belong to it. */
export async function validateTask(
  values: TaskFormValues,
  actor: Pick<User, "id" | "role">,
): Promise<{ data: TaskInput } | { errors: TaskFormErrors }> {
  const errors: TaskFormErrors = {};
  const result = schema.safeParse(values);
  if (!result.success) {
    for (const issue of result.error.issues) errors[issue.path[0] as keyof TaskFormValues] ??= issue.message;
  }
  const dueDate = values.dueDate ? parseDateInput(values.dueDate) : null;
  if (values.dueDate && !dueDate) errors.dueDate = "That isn't a valid date.";

  const [project, phase, assignee] = await Promise.all([
    values.projectId
      ? db.project.findFirst({ where: { AND: [{ id: values.projectId }, projectScope(actor)] }, select: { id: true, pmId: true } })
      : null,
    values.phaseId && values.projectId
      ? db.phase.findFirst({ where: { id: values.phaseId, projectId: values.projectId }, select: { id: true } })
      : null,
    values.assigneeId ? db.user.findFirst({ where: { id: values.assigneeId, active: true }, select: { id: true } }) : null,
  ]);
  if (values.projectId && (!project || !can.assignTasks(actor, project))) errors.projectId = "You can't add tasks to that project.";
  if (values.phaseId && !phase) errors.phaseId = "That phase isn't part of this project.";
  if (values.assigneeId && !assignee) errors.assigneeId = "That person can't be given tasks. Choose someone else.";

  if (!result.success || Object.keys(errors).length > 0) return { errors };
  const d = result.data;
  return {
    data: {
      projectId: d.projectId,
      phaseId: d.phaseId || null,
      title: d.title,
      description: d.description || null,
      assigneeId: d.assigneeId,
      dueDate: dueDate!,
    },
  };
}
