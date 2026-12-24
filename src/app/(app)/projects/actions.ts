"use server";

import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { koboToInput } from "@/lib/money";
import { can, projectScope } from "@/lib/permissions";
import { nextCode, readValues, validate, type Parsed, type ProjectFormState } from "./project-input";

export type { ProjectFormState, ProjectFormValues } from "./project-input";

const isUniqueClash = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

function clientData(client: Parsed["client"]) {
  if (!client) return { disconnect: true } as const;
  if ("id" in client) return { connect: { id: client.id } };
  return { create: { name: client.newName } };
}

// ---------- Create ----------

export async function createProject(prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  const user = await requireUser();
  const values = readValues(formData);
  const fail = (state: Omit<ProjectFormState, "values" | "attempt">): ProjectFormState => ({
    ...state,
    values,
    attempt: (prev.attempt ?? 0) + 1,
  });
  if (!can.createProject(user)) return fail({ formError: "Only a director can create projects." });

  const result = await validate(values);
  if ("errors" in result) return fail({ errors: result.errors });
  const p = result.data;

  // A generated code can collide if two directors save at once: try the next number.
  let id: string | null = null;
  for (let tries = 0; tries < 3 && !id; tries++) {
    const code = p.code || (await nextCode(p.siteId, p.startDate));
    try {
      const created = await db.project.create({
        data: {
          code,
          name: p.name,
          description: p.description,
          status: p.status,
          budgetKobo: p.budgetKobo,
          startDate: p.startDate,
          endDate: p.endDate,
          site: { connect: { id: p.siteId } },
          pm: { connect: { id: p.pmId } },
          ...(p.client ? { client: clientData(p.client) } : {}),
        },
        select: { id: true },
      });
      id = created.id;
    } catch (e) {
      if (!isUniqueClash(e)) throw e;
      if (p.code) return fail({ errors: { code: `${p.code} is already used by another project.` } });
    }
  }
  if (!id) return fail({ formError: "Couldn't pick a free project code. Type one in and save again." });

  redirect(`/projects/${id}`);
}

// ---------- Edit ----------

export async function updateProject(
  projectId: string,
  prev: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  const user = await requireUser();
  const values = readValues(formData);
  const fail = (state: Omit<ProjectFormState, "values" | "attempt">): ProjectFormState => ({
    ...state,
    values,
    attempt: (prev.attempt ?? 0) + 1,
  });

  const project = await db.project.findFirst({ where: { AND: [{ id: projectId }, projectScope(user)] } });
  if (!project || !can.planProject(user, project)) return fail({ formError: "You can't edit this project." });

  // Only a director changes the budget, the site, the code or who runs the project. The PM's form shows
  // these as read-only; whatever arrives for them is replaced with the current values before validating.
  const isDirector = user.role === "DIRECTOR";
  if (!isDirector) {
    values.code = project.code;
    values.siteId = project.siteId;
    values.pmId = project.pmId;
    values.budget = koboToInput(project.budgetKobo);
  }

  const result = await validate(values);
  if ("errors" in result) {
    if (!isDirector) values.budget = ""; // PMs don't see budgets, so it isn't sent back to their form
    return fail({ errors: result.errors });
  }
  const p = result.data;

  try {
    await db.project.update({
      where: { id: project.id },
      data: {
        name: p.name,
        description: p.description,
        status: p.status,
        startDate: p.startDate,
        endDate: p.endDate,
        client: clientData(p.client),
        ...(isDirector
          ? {
              code: p.code || project.code,
              budgetKobo: p.budgetKobo,
              site: { connect: { id: p.siteId } },
              pm: { connect: { id: p.pmId } },
            }
          : {}),
      },
    });
  } catch (e) {
    if (isUniqueClash(e)) return fail({ errors: { code: `${p.code} is already used by another project.` } });
    throw e;
  }

  redirect(`/projects/${project.id}`);
}
