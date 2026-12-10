"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SignInState = { error?: string; email?: string };
export type ResetState = { sent?: boolean; error?: string };

const email = z.string().trim().toLowerCase().pipe(z.email());

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = z
    .object({ email, password: z.string().min(1) })
    .safeParse({ email: formData.get("email"), password: formData.get("password") });
  const typedEmail = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: "Enter your work email and password.", email: typedEmail };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Email or password is wrong.", email: typedEmail };

  // A Supabase login alone isn't enough: the person needs an active account in the platform.
  const account = await db.user.findFirst({ where: { email: parsed.data.email, active: true }, select: { id: true } });
  if (!account) {
    await supabase.auth.signOut();
    return { error: "This email has no active account. Ask a director to add you.", email: typedEmail };
  }

  redirect("/dashboard");
}

export async function requestPasswordReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${process.env.APP_URL}/auth/confirm?next=/account/password`,
  });
  if (error?.status === 429) return { error: "Too many requests. Wait a minute, then try again." };

  // Same answer whether or not the address has an account, so the form can't be used to find out who works here.
  return { sent: true };
}
