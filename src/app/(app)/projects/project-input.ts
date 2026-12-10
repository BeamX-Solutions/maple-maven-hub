// Reading and checking the project form. Kept apart from actions.ts ("use server" files may only export
// async functions) so it can be imported and tested on its own.

import { type ProjectStatus, type User } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { parseDateInput } from "@/lib/format";
import { nairaToKobo } from "@/lib/money";
import { NEW_CLIENT } from "./form-shared";

export type ProjectFormValues = {
  name: string;
  code: string;
  siteId: string;
  pmId: string;
  clientId: string;
  newClientName: string;
  status: string;
  budget: string;
  startDate: string;
  endDate: string;
  description: string;
};
export type ProjectFormState = {
  errors?: Partial<Record<keyof ProjectFormValues, string>>;
  formError?: string;
  values?: ProjectFormValues;
  /** Bumped on every failed submit so the form re-mounts with the values the user typed. */
  attempt?: number;
};

const STATUSES = ["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"] as const satisfies ProjectStatus[];
// Who can be put in charge of a project. Directors can run one themselves.
const PM_ROLES: User["role"][] = ["PROJECT_MANAGER", "DIRECTOR"];

const schema = z.object({
  name: z.string().trim().min(1, "Give the project a name.").max(120, "Keep the name under 120 characters."),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || /^[A-Z0-9][A-Z0-9-]{1,23}$/.test(v), "Use letters, numbers and dashes, e.g. LAG-2027-001."),
  siteId: z.string().min(1, "Choose a site."),
  pmId: z.string().min(1, "Choose a project manager."),
  clientId: z.string(),
  newClientName: z.string().trim().max(120, "Keep the client name under 120 characters."),
  status: z.enum(STATUSES, "Choose a status."),
  budget: z.string().trim().min(1, "Enter the budget."),
  startDate: z.string().min(1, "Choose a start date."),
  endDate: z.string().min(1, "Choose an end date."),
  description: z.string().trim().max(5000, "Keep the description under 5,000 characters."),
});

export function readValues(formData: FormData): ProjectFormValues {
  const get = (key: string) => String(formData.get(key) ?? "");
  return {
    name: get("name"),
    code: get("code"),
    siteId: get("siteId"),
    pmId: get("pmId"),
    clientId: get("clientId"),
    newClientName: get("newClientName"),
    status: get("status"),
    budget: get("budget"),
    startDate: get("startDate"),
    endDate: get("endDate"),
    description: get("description"),
  };
}

export type Parsed = {
  name: string;
  code: string;
  siteId: string;
  pmId: string;
  client: { id: string } | { newName: string } | null;
  status: ProjectStatus;
  budgetKobo: bigint;
  startDate: Date;
  endDate: Date;
  description: string | null;
};

/** Validates the form, including that the site, PM and client exist. Returns errors keyed by field. */
export async function validate(values: ProjectFormValues): Promise<{ data: Parsed } | { errors: ProjectFormState["errors"] }> {
  const result = schema.safeParse(values);
  const errors: NonNullable<ProjectFormState["errors"]> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path[0] as keyof ProjectFormValues;
      errors[key] ??= issue.message;
    }
  }

  let budgetKobo = 0n;
  if (values.budget.trim() && !errors.budget) {
    try {
      budgetKobo = nairaToKobo(values.budget);
    } catch {
      errors.budget = "Enter an amount in naira, e.g. 42,000,000.";
    }
  }

  const startDate = values.startDate ? parseDateInput(values.startDate) : null;
  const endDate = values.endDate ? parseDateInput(values.endDate) : null;
  if (values.startDate && !startDate) errors.startDate = "That isn't a valid date.";
  if (values.endDate && !endDate) errors.endDate = "That isn't a valid date.";
  if (startDate && endDate && endDate < startDate) errors.endDate = "The end date must be on or after the start date.";

  if (values.clientId === NEW_CLIENT && !values.newClientName.trim()) errors.newClientName = "Enter the client's name.";

  const [site, pm, client] = await Promise.all([
    values.siteId ? db.site.findFirst({ where: { id: values.siteId, active: true }, select: { id: true } }) : null,
    values.pmId
      ? db.user.findFirst({ where: { id: values.pmId, active: true, role: { in: PM_ROLES } }, select: { id: true } })
      : null,
    values.clientId && values.clientId !== NEW_CLIENT
      ? db.client.findUnique({ where: { id: values.clientId }, select: { id: true } })
      : null,
  ]);
  if (values.siteId && !site) errors.siteId = "That site isn't available any more. Choose another.";
  if (values.pmId && !pm) errors.pmId = "That person can't manage projects. Choose another.";
  if (values.clientId && values.clientId !== NEW_CLIENT && !client) errors.clientId = "That client wasn't found. Choose another.";

  if (Object.keys(errors).length > 0 || !result.success) return { errors };

  const d = result.data;
  return {
    data: {
      name: d.name,
      code: d.code,
      siteId: d.siteId,
      pmId: d.pmId,
      client: d.clientId === NEW_CLIENT ? { newName: d.newClientName } : d.clientId ? { id: d.clientId } : null,
      status: d.status,
      budgetKobo,
      startDate: startDate!,
      endDate: endDate!,
      description: d.description || null,
    },
  };
}

/** Next free code for a site and year: first three letters of the site, then the year, then a number. LAG-2027-003. */
export async function nextCode(siteId: string, startDate: Date): Promise<string> {
  const site = await db.site.findUniqueOrThrow({ where: { id: siteId }, select: { name: true } });
  const prefix = site.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "PRJ";
  const year = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Africa/Lagos" }).format(startDate);
  const stem = `${prefix}-${year}-`;
  const existing = await db.project.findMany({ where: { code: { startsWith: stem } }, select: { code: true } });
  const max = existing.reduce((m, p) => Math.max(m, Number(p.code.slice(stem.length)) || 0), 0);
  return `${stem}${String(max + 1).padStart(3, "0")}`;
}

