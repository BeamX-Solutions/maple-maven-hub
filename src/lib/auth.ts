import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { Role, User } from "@prisma/client";
import { db } from "./db";
import { createSupabaseServerClient } from "./supabase/server";

/**
 * The signed-in platform user, or null. Links the Supabase Auth user to our User row by email on first login.
 * Memoised per request, so the shell and the page share one lookup.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  // Who is signed in is decided per request, never in a prefetch: Supabase reads the clock to check the
  // session, which Next forbids before request-time work (link prefetches make cookies available early).
  await connection();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser?.email) return null;

  const user = await db.user.findFirst({
    where: { OR: [{ authUserId: authUser.id }, { email: authUser.email.toLowerCase() }], active: true },
  });
  if (user && !user.authUserId) {
    return db.user.update({ where: { id: user.id }, data: { authUserId: authUser.id } });
  }
  return user;
});

/** Use at the top of a page or server action. Redirects if signed out or not in one of the roles. */
export async function requireUser(roles?: Role[]): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect("/dashboard?denied=1");
  return user;
}
