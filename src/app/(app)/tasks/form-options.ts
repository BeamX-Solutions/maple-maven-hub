import "server-only";
import type { User } from "@prisma/client";
import { db } from "@/lib/db";
import { ROLE_LABEL } from "@/lib/format";

export type TaskProjectOption = { value: string; label: string; phases: { value: string; label: string }[] };

/**
 * Projects the actor can add tasks to (open ones; plus `includeProjectId`, the task's current project, when editing),
 * each with its phases; and everyone who can be given a task.
 */
export async function taskFormOptions(actor: Pick<User, "id" | "role">, includeProjectId?: string) {
  const plannable = actor.role === "DIRECTOR" ? {} : { pmId: actor.id };
  const [projects, people] = await Promise.all([
    db.project.findMany({
      where: {
        AND: [plannable, { OR: [{ status: { notIn: ["COMPLETED", "CANCELLED"] } }, ...(includeProjectId ? [{ id: includeProjectId }] : [])] }],
      },
      select: { id: true, code: true, name: true, phases: { select: { id: true, name: true }, orderBy: [{ order: "asc" }, { id: "asc" }] } },
      orderBy: { code: "asc" },
    }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
  ]);
  return {
    projects: projects.map<TaskProjectOption>((p) => ({
      value: p.id,
      label: `${p.code} · ${p.name}`,
      phases: p.phases.map((ph) => ({ value: ph.id, label: ph.name })),
    })),
    people: people.map((u) => ({ value: u.id, label: `${u.name} (${ROLE_LABEL[u.role].toLowerCase()})` })),
  };
}
