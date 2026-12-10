"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Uses the one-time token from a director's sign-in link, then sends the person to choose a password. */
export async function acceptLink(formData: FormData) {
  const tokenHash = String(formData.get("token_hash") ?? "");
  const type = formData.get("type") === "invite" ? "invite" : "recovery";
  if (!tokenHash) redirect("/login?error=link");

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) redirect("/login?error=link");

  redirect(type === "invite" ? "/account/password?welcome=1" : "/account/password");
}
