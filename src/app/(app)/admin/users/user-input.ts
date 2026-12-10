// Reading and checking the add/edit person form. Kept apart from actions.ts ("use server" files may only export
// async functions) so it can be imported and tested on its own.

import type { Role } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";

export type UserFormValues = { name: string; email: string; role: string; phone: string };
export type UserFormErrors = Partial<Record<keyof UserFormValues, string>>;
export type UserInput = { name: string; email: string; role: Role; phone: string | null };

const ROLES = ["DIRECTOR", "PROJECT_MANAGER", "SITE_STAFF", "ACCOUNTS"] as const satisfies Role[];

const schema = z.object({
  name: z.string().trim().min(1, "Enter their full name.").max(80, "Keep the name under 80 characters."),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address, e.g. name@example.com.")),
  role: z.enum(ROLES, "Choose a role."),
  phone: z.string().trim(),
});

export function readUserValues(formData: FormData): UserFormValues {
  const get = (key: string) => String(formData.get(key) ?? "");
  return { name: get("name"), email: get("email"), role: get("role"), phone: get("phone") };
}

/** Validates the form; `exceptId` is the person being edited, so their own email doesn't count as taken. */
export async function validateUser(
  values: UserFormValues,
  exceptId?: string,
): Promise<{ data: UserInput } | { errors: UserFormErrors; existing?: { id: string; active: boolean } }> {
  const errors: UserFormErrors = {};
  const result = schema.safeParse(values);
  if (!result.success) {
    for (const issue of result.error.issues) errors[issue.path[0] as keyof UserFormValues] ??= issue.message;
  }

  const phone = values.phone.trim() ? normalizePhone(values.phone) : null;
  if (values.phone.trim() && !phone) {
    errors.phone = "Enter a Nigerian mobile number (0803 123 4567) or a full international number starting with +.";
  }

  if (result.success) {
    const existing = await db.user.findUnique({ where: { email: result.data.email }, select: { id: true, active: true } });
    if (existing && existing.id !== exceptId) {
      errors.email = existing.active
        ? "Someone already has an account with this email."
        : "This email belongs to a deactivated account. Open it from the list to reactivate it.";
      return { errors, existing };
    }
  }

  if (!result.success || Object.keys(errors).length > 0) return { errors };
  return { data: { ...result.data, phone } };
}

/** Projects someone still runs: they must be handed to another PM before the person is deactivated or demoted. */
export function openProjectsManagedBy(userId: string) {
  return db.project.count({ where: { pmId: userId, status: { in: ["PLANNING", "ACTIVE", "ON_HOLD"] } } });
}
