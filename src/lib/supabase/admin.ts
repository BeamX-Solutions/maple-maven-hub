import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Supabase with the project's secret key: Auth admin (logins, sign-in links) and Storage (private files).
 * It bypasses every rule in Supabase: server only, never in a NEXT_PUBLIC_ variable. Null until the key is in .env.
 */
export function supabaseService() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Supabase Auth admin API, or null without the secret key. */
export function supabaseAdmin() {
  return supabaseService()?.auth.admin ?? null;
}
