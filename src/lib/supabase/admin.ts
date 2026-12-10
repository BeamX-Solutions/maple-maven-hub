import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Supabase Auth admin API (create logins, sign-in links, block accounts). Needs the project's secret key, which
 * bypasses every rule in Supabase: server only, never in a NEXT_PUBLIC_ variable. Null until the key is in .env.
 */
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;
}
