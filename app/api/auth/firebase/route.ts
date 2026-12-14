import { NextResponse, type NextRequest } from "next/server";
import { birthdateProblem, normalizeUsername, usernameProblem } from "@/lib/accounts/validation";
import { readFirebaseConfig } from "@/lib/firebase/env";
import { verifyFirebaseToken } from "@/lib/firebase/verify";
import { adminClient } from "@/lib/supabase/admin";
import { readSupabaseConfig } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { isPlaceholderEmail } from "@/lib/yapin/rules";

const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

/**
 * POST /api/auth/firebase  { idToken, username?, birthdate? }
 *
 * Firebase Auth does the sign in (email and password, Google). This turns a
 * verified Firebase ID token into the normal Supabase session cookie, so row
 * level security, the RPCs and every other route work exactly as before.
 *
 * The account is matched by the email Firebase has verified: someone who
 * signed up with Supabase before keeps their account, anyone new gets one.
 * An unverified email is refused, because matching on it would let anybody
 * sign in to somebody else's account. Like the Yapin' route, the session is
 * made with the service role: a one time magic link token the server redeems
 * at once, never sent anywhere.
 *
 * username and birthdate are only read for a new account (the sign up form
 * keeps them until the email is verified); the database trigger refuses
 * under 13, and complete_signup on /welcome confirms them.
 */
export async function POST(request: NextRequest) {
  const firebase = readFirebaseConfig();
  if (!firebase || !readSupabaseConfig()) return fail("not_configured", 503);
  const admin = adminClient();
  const session = await createClient();
  if (!admin || !session) return fail("not_configured", 503);

  let body: { idToken?: unknown; username?: unknown; birthdate?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail("bad_request", 400);
  }
  if (typeof body.idToken !== "string" || body.idToken.length < 20 || body.idToken.length > 8192) return fail("bad_request", 400);

  let identity;
  try {
    identity = await verifyFirebaseToken(body.idToken, firebase.projectId);
  } catch {
    return fail("invalid_token", 401);
  }
  const email = identity.email?.trim().toLowerCase() ?? null;
  if (!email) return fail("no_email", 400);
  if (!identity.emailVerified) return fail("email_not_verified", 403);
  // Those addresses belong to Sign in with Yapin' accounts and are never matched by email.
  if (isPlaceholderEmail(email)) return fail("bad_request", 400);

  const username = typeof body.username === "string" ? normalizeUsername(body.username) : "";
  const birthdate = typeof body.birthdate === "string" ? body.birthdate : "";
  const wantsName = username !== "" && usernameProblem(username) === null;
  const birthProblem = birthdate ? birthdateProblem(birthdate) : null;
  if (birthProblem === "too_young") return fail("too_young", 400);

  // A new account. An existing one answers "already registered", which is fine: it just signs in.
  const { error: createError } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: {
      ...(wantsName ? { username } : {}),
      ...(birthdate && !birthProblem ? { birthdate } : {}),
      ...(identity.name ? { full_name: identity.name } : {}),
      ...(identity.picture ? { avatar_url: identity.picture } : {}),
    },
  });
  if (createError && !/already|exists|registered/i.test(`${createError.code ?? ""} ${createError.message}`)) {
    return fail("create_failed", 500);
  }

  const { data: magic, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = magic?.properties?.hashed_token;
  if (linkError || !tokenHash) return fail("session_failed", 500);
  const { data: signedIn, error: otpError } = await session.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  if (otpError || !signedIn.user) return fail("session_failed", 500);

  const { data: profile } = await session.from("profiles").select("onboarded").eq("id", signedIn.user.id).maybeSingle();
  return NextResponse.json({ ok: true, onboarded: profile?.onboarded === true }, { headers });
}
