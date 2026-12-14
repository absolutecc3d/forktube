"use client";

import { useEffect } from "react";
import { useSession, type SessionUser } from "@/lib/store/session";
import type { FirebaseConfig } from "@/lib/firebase/env";
import type { SupabaseConfig } from "@/lib/supabase/env";

/**
 * Hands what the server read for this request (database and sign in settings, the signed
 * in person, evaluated feature flags) to the browser store.
 */
export function SessionProvider({
  config,
  firebase,
  user,
  flags,
}: {
  config: SupabaseConfig | null;
  firebase: FirebaseConfig | null;
  user: SessionUser | null;
  flags: Record<string, boolean>;
}) {
  const setSession = useSession((s) => s.setSession);
  useEffect(() => {
    setSession({ config, firebase, user, flags });
  }, [config, firebase, user, flags, setSession]);
  return null;
}
