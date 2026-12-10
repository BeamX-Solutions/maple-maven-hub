import "server-only";
import { supabaseAdmin } from "./supabase/admin";

export type SignInLink =
  | { ok: true; url: string; authUserId: string; kind: "invite" | "recovery" }
  | { ok: false; error: string };

/**
 * A one-time link that signs the person in and takes them to choose a password. The director shares it
 * (WhatsApp, in person) instead of Supabase emailing it: no email provider is set up yet, and Supabase's
 * built-in email allows only a few messages an hour.
 *
 * New people get an invite link, which also creates their Supabase login. People who already have a login
 * (a reset, or a resent invite) get a recovery link. The link opens /auth/accept, which asks for a tap
 * before using the token, so WhatsApp's link preview can't use it up.
 */
export async function createSignInLink(email: string): Promise<SignInLink> {
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, error: "Sign-in links need the Supabase secret key in .env (SUPABASE_SERVICE_ROLE_KEY)." };

  let { data, error } = await admin.generateLink({ type: "invite", email });
  if (error && (error.code === "email_exists" || error.status === 422)) {
    ({ data, error } = await admin.generateLink({ type: "recovery", email }));
  }
  if (error || !data.user) {
    console.error("generateLink failed", error?.code, error?.message);
    return { ok: false, error: "Supabase couldn't create a sign-in link. Try again in a minute." };
  }

  const kind = data.properties.verification_type === "invite" ? "invite" : "recovery";
  const url = new URL("/auth/accept", process.env.APP_URL ?? "http://localhost:3000");
  url.searchParams.set("token_hash", data.properties.hashed_token);
  url.searchParams.set("type", kind);
  return { ok: true, url: url.toString(), authUserId: data.user.id, kind };
}

/** Block or unblock someone's Supabase login, alongside our own `active` flag (which already locks them out). */
export async function setLoginBlocked(authUserId: string, blocked: boolean): Promise<boolean> {
  const admin = supabaseAdmin();
  if (!admin) return false;
  const { error } = await admin.updateUserById(authUserId, { ban_duration: blocked ? "876000h" : "none" });
  if (error) console.error("ban update failed", error.code, error.message);
  return !error;
}

/** Last sign-in per Supabase login id, to tell "Invited" (never signed in) from "Active". Null without the key. */
export async function lastSignIns(): Promise<Map<string, string | null> | null> {
  const admin = supabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin.listUsers({ perPage: 1000 });
  if (error) {
    console.error("listUsers failed", error.code, error.message);
    return null;
  }
  return new Map(data.users.map((u) => [u.id, u.last_sign_in_at ?? null]));
}
