// The Firebase settings, read on the server at request time (never frozen into
// the build), like the Supabase ones. Firebase only does sign in: the data
// stays in Supabase. No imports, so the tests can load this file directly.

export const FIREBASE_API_KEY_ENV = "NEXT_PUBLIC_FIREBASE_API_KEY";
export const FIREBASE_AUTH_DOMAIN_ENV = "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN";
export const FIREBASE_PROJECT_ID_ENV = "NEXT_PUBLIC_FIREBASE_PROJECT_ID";
export const FIREBASE_APP_ID_ENV = "NEXT_PUBLIC_FIREBASE_APP_ID";

export type FirebaseConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string | null;
};

/**
 * The web app settings from the Firebase console (Project settings > Your apps).
 * All of them are public by design: they end up in the browser. Returns null
 * unless the API key and the project id are set; the auth domain defaults to
 * <project id>.firebaseapp.com.
 */
export function readFirebaseConfig(env: Record<string, string | undefined> = process.env): FirebaseConfig | null {
  const apiKey = env[FIREBASE_API_KEY_ENV]?.trim();
  const projectId = env[FIREBASE_PROJECT_ID_ENV]?.trim();
  if (!apiKey || !projectId || !/^[a-z0-9][a-z0-9-]*$/i.test(projectId)) return null;
  const authDomain = env[FIREBASE_AUTH_DOMAIN_ENV]?.trim() || `${projectId}.firebaseapp.com`;
  const appId = env[FIREBASE_APP_ID_ENV]?.trim() || null;
  return { apiKey, authDomain, projectId, appId };
}
