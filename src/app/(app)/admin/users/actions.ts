"use server";

import { refresh, revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { createSignInLink, setLoginBlocked } from "@/lib/sign-in-links";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { openProjectsManagedBy, readUserValues, validateUser, type UserFormErrors, type UserFormValues } from "./user-input";

// Only directors manage people (can.manageUsers). Every action checks again on the server.
const MANAGE = ["DIRECTOR"] as const;
const RUNS_PROJECTS = ["PROJECT_MANAGER", "DIRECTOR"];

export type LinkResult = { url: string; kind: "invite" | "recovery" };

export type UserFormState = {
  errors?: UserFormErrors;
  formError?: string;
  values?: UserFormValues;
  /** Bumped on every submit so the form re-mounts with the right values (React resets a form after its action). */
  attempt?: number;
  saved?: boolean;
  created?: { id: string; name: string; phone: string | null; link: LinkResult | null; linkError?: string };
};

const isUniqueClash = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// ---------- Add ----------

export async function createUser(prev: UserFormState, formData: FormData): Promise<UserFormState> {
  await requireUser([...MANAGE]);
  const values = readUserValues(formData);
  const fail = (s: Pick<UserFormState, "errors" | "formError">): UserFormState => ({ ...s, values, attempt: (prev.attempt ?? 0) + 1 });

  const result = await validateUser(values);
  if ("errors" in result) return fail({ errors: result.errors });
  const u = result.data;

  // The link also creates their Supabase login, so it comes first: without one they could never sign in.
  const link = await createSignInLink(u.email);
  if (!link.ok) return fail({ formError: link.error });

  try {
    const created = await db.user.create({
      data: { name: u.name, email: u.email, role: u.role, phone: u.phone, authUserId: link.authUserId },
      select: { id: true },
    });
    revalidatePath("/admin/users");
    return { created: { id: created.id, name: u.name, phone: u.phone, link: { url: link.url, kind: link.kind } } };
  } catch (e) {
    if (isUniqueClash(e)) return fail({ formError: "That login is already linked to another person in the platform." });
    throw e;
  }
}

// ---------- Edit ----------

export async function updateUser(userId: string, prev: UserFormState, formData: FormData): Promise<UserFormState> {
  const me = await requireUser([...MANAGE]);
  const values = readUserValues(formData);
  const attempt = (prev.attempt ?? 0) + 1;
  const fail = (s: Pick<UserFormState, "errors" | "formError">): UserFormState => ({ ...s, values, attempt });

  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return fail({ formError: "This person wasn't found. They may have been removed." });

  const result = await validateUser(values, target.id);
  if ("errors" in result) return fail({ errors: result.errors });
  const u = result.data;

  if (u.role !== target.role) {
    if (target.id === me.id) return fail({ errors: { role: "You can't change your own role. Ask another director." } });
    if (!RUNS_PROJECTS.includes(u.role)) {
      const open = await openProjectsManagedBy(target.id);
      if (open > 0) {
        return fail({
          errors: { role: `${target.name} manages ${open === 1 ? "1 open project" : `${open} open projects`}. Give them to another PM first.` },
        });
      }
    }
  }

  // Their Supabase login uses the email too, so change it there first.
  if (u.email !== target.email && target.authUserId) {
    const admin = supabaseAdmin();
    if (!admin) return fail({ errors: { email: "Changing an email needs the Supabase secret key in .env." } });
    const { error } = await admin.updateUserById(target.authUserId, { email: u.email, email_confirm: true });
    if (error) return fail({ errors: { email: "Supabase wouldn't accept this email. It may belong to another login." } });
  }

  try {
    await db.user.update({ where: { id: target.id }, data: { name: u.name, email: u.email, role: u.role, phone: u.phone } });
  } catch (e) {
    if (isUniqueClash(e)) return fail({ errors: { email: "Someone already has an account with this email." } });
    throw e;
  }
  revalidatePath("/admin/users");
  refresh(); // the heading, and the sidebar if you edited yourself
  return { saved: true, attempt, values: { name: u.name, email: u.email, role: u.role, phone: u.phone ?? "" } };
}

// ---------- Account: sign-in link, deactivate, reactivate ----------

export type AccountState = { link?: LinkResult; error?: string; message?: string };

export async function createLinkForUser(userId: string): Promise<AccountState> {
  await requireUser([...MANAGE]);
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { error: "This person wasn't found." };
  if (!target.active) return { error: "Reactivate this account before creating a sign-in link." };

  const link = await createSignInLink(target.email);
  if (!link.ok) return { error: link.error };
  if (target.authUserId !== link.authUserId) {
    await db.user.update({ where: { id: target.id }, data: { authUserId: link.authUserId } });
  }
  return { link: { url: link.url, kind: link.kind } };
}

export async function setUserActive(userId: string, active: boolean): Promise<AccountState> {
  const me = await requireUser([...MANAGE]);
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { error: "This person wasn't found." };
  if (target.id === me.id) return { error: "You can't deactivate your own account." };

  let openTasks = 0;
  if (!active) {
    const open = await openProjectsManagedBy(target.id);
    if (open > 0) {
      return { error: `${target.name} manages ${open === 1 ? "1 open project" : `${open} open projects`}. Give them to another PM first.` };
    }
    openTasks = await db.task.count({ where: { assigneeId: target.id, status: { not: "DONE" } } });
  }

  await db.user.update({ where: { id: target.id }, data: { active } });
  // Our `active` flag already locks them out of every page; blocking the Supabase login as well stops new sessions.
  const blocked = target.authUserId ? await setLoginBlocked(target.authUserId, !active) : true;

  revalidatePath("/admin/users");
  refresh();

  const parts = [active ? `${target.name} can sign in again.` : `${target.name} can no longer sign in.`];
  if (!blocked) parts.push("(Their Supabase login couldn't be updated, but the platform itself still applies this.)");
  if (openTasks > 0) parts.push(`They still have ${openTasks === 1 ? "1 open task" : `${openTasks} open tasks`} to hand to someone else.`);
  return { message: parts.join(" ") };
}
