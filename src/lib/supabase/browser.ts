"use client";

import { createClient } from "@supabase/supabase-js";

/** Public (anon) client for the browser. Used only to upload a file to a one-time signed URL the server created. */
export function supabaseBrowser() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
