import "server-only";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { readSupabaseConfig } from "./env";

/** The Supabase secret key (or the legacy service_role key), server only. */
export const SERVICE_ROLE_KEY_ENV = "SUPABASE_SERVICE_ROLE_KEY";

/**
 * A client with the service role key, or null when the database or the key is
 * not set. It can read and change everything: only the sign in routes
 * (Firebase, Yapin') use it, never for anything the browser sends as is.
 */
export function adminClient(): SupabaseClient | null {
  const config = readSupabaseConfig();
  const key = process.env[SERVICE_ROLE_KEY_ENV]?.trim();
  if (!config || !key) return null;
  return createSupabaseClient(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
