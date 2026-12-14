"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import { useSession } from "@/lib/store/session";
import { createClient } from "@/lib/supabase/client";

/**
 * Sign in with Firebase Auth. Firebase only proves who someone is: right
 * after it does, /api/auth/firebase swaps the Firebase ID token for the
 * normal Supabase session cookie (see that route), and the rest of the app
 * keeps using Supabase. Every function here answers with a result instead of
 * throwing. The error texts are the ones accountErrorText already knows.
 */

export type AuthResult = { ok: true; onboarded: boolean } | { ok: false; error: string };

/** Sign in with Firebase is set up (the settings reached the browser). */
export function firebaseReady(): boolean {
  return useSession.getState().firebase !== null;
}

function firebaseAuth(): Auth | null {
  const config = useSession.getState().firebase;
  if (!config) return null;
  const app: FirebaseApp = getApps().length
    ? getApp()
    : initializeApp({
        apiKey: config.apiKey,
        authDomain: config.authDomain,
        projectId: config.projectId,
        ...(config.appId ? { appId: config.appId } : {}),
      });
  return getAuth(app);
}

const NOT_SET_UP = "Sign in is not set up yet.";

/** Firebase error code to a text accountErrorText shows as is, or already friendly. */
function errorText(e: unknown): string {
  const code = typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "Invalid login credentials";
    case "auth/email-already-in-use":
      return "User already registered";
    case "auth/weak-password":
      return "Use 8 or more characters for your password.";
    case "auth/too-many-requests":
      return "Too many tries. Wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "Could not reach the sign in service. Check your connection.";
    case "auth/popup-blocked":
      return "Your browser blocked the Google window. Allow pop-ups for this site and try again.";
    case "auth/operation-not-allowed":
      return "That way of signing in is not switched on yet. Use another one for now.";
    case "auth/unauthorized-domain":
      return "This address is not allowed to sign in yet.";
    default:
      return "Something went wrong. Try again.";
  }
}

// The sign up form keeps the username and birthday until the email is verified. ----

const PENDING_KEY = "sloptube.pendingSignup";
type Pending = { email: string; username: string; birthdate: string };

function savePending(p: Pending) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(p));
  } catch {
    // Private mode: /welcome asks for them after the first sign in instead.
  }
}

function takePending(email: string | null): Pending | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Pending>;
    if (!email || p.email?.toLowerCase() !== email.toLowerCase()) return null;
    if (typeof p.username !== "string" || typeof p.birthdate !== "string") return null;
    return { email: p.email, username: p.username, birthdate: p.birthdate };
  } catch {
    return null;
  }
}

function clearPending() {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // nothing to clear
  }
}

// The swap ---------------------------------------------------------------------------

/** Turns the signed in Firebase user into the Supabase session cookie. */
async function startSession(user: User): Promise<AuthResult> {
  const idToken = await user.getIdToken();
  const pending = takePending(user.email);
  let res: Response;
  try {
    res = await fetch("/api/auth/firebase", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken, ...(pending ? { username: pending.username, birthdate: pending.birthdate } : {}) }),
    });
  } catch {
    return { ok: false, error: errorText({ code: "auth/network-request-failed" }) };
  }
  const data = (await res.json().catch(() => null)) as { ok?: boolean; onboarded?: boolean; error?: string } | null;
  if (!res.ok || !data?.ok) {
    switch (data?.error) {
      case "email_not_verified":
        return { ok: false, error: "Email not confirmed" };
      case "too_young":
        return { ok: false, error: "too_young" };
      case "not_configured":
        return { ok: false, error: NOT_SET_UP };
      default:
        return { ok: false, error: "Something went wrong. Try again." };
    }
  }
  clearPending();
  return { ok: true, onboarded: data.onboarded === true };
}

// The ways in ------------------------------------------------------------------------

export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  const auth = firebaseAuth();
  if (!auth) return { ok: false, error: NOT_SET_UP };
  try {
    const { user } = await signInWithEmailAndPassword(auth, email, password);
    if (!user.emailVerified) {
      // Send the link again so a lost first mail is not a dead end.
      await sendEmailVerification(user, { url: `${window.location.origin}/login` }).catch(() => null);
      await signOut(auth);
      return { ok: false, error: "Email not confirmed" };
    }
    return await startSession(user);
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
}

/** Makes the account and sends the verification link. No session until the link is opened. */
export async function signUpWithEmail(
  email: string,
  password: string,
  details: { username: string; birthdate: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = firebaseAuth();
  if (!auth) return { ok: false, error: NOT_SET_UP };
  try {
    const { user } = await createUserWithEmailAndPassword(auth, email, password);
    savePending({ email, ...details });
    await sendEmailVerification(user, { url: `${window.location.origin}/login` });
    await signOut(auth);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
}

export async function signInWithGoogle(): Promise<AuthResult | { ok: false; error: "" }> {
  const auth = firebaseAuth();
  if (!auth) return { ok: false, error: NOT_SET_UP };
  try {
    const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
    return await startSession(user);
  } catch (e) {
    const code = typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : "";
    // Closing the window is not an error.
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return { ok: false, error: "" };
    return { ok: false, error: errorText(e) };
  }
}

/** Always answers the same, so it cannot be used to find out who has an account. */
export async function sendPasswordReset(email: string): Promise<void> {
  const auth = firebaseAuth();
  if (!auth) return;
  await sendPasswordResetEmail(auth, email, { url: `${window.location.origin}/login` }).catch(() => null);
}

// Out ---------------------------------------------------------------------------------

/** Ends the Supabase session and the Firebase one. */
export async function signOutEverywhere(): Promise<void> {
  await createClient()?.auth.signOut();
  const auth = firebaseAuth();
  if (auth) await signOut(auth).catch(() => null);
}

/**
 * Removes the Firebase user of the account that was just deleted, so the same
 * address starts clean. Best effort: Firebase wants a recent sign in for this,
 * and the Supabase account is already gone either way.
 */
export async function deleteFirebaseUser(): Promise<void> {
  const user = firebaseAuth()?.currentUser;
  if (user) await deleteUser(user).catch(() => null);
}
