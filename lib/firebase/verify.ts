// Checks a Firebase ID token on the server. Firebase signs them with Google's
// public keys, so no service account is needed, only the project id. The only
// import is jose, so the tests can load this file directly.
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

export type FirebaseIdentity = {
  /** Firebase's own user id. Not used as the account id: accounts are matched by verified email. */
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
  /** password, google.com, ... */
  provider: string | null;
};

let remoteKeys: JWTVerifyGetKey | null = null;
/** Google's keys, fetched once and cached by jose (it honours their cache headers). */
function googleKeys(): JWTVerifyGetKey {
  remoteKeys ??= createRemoteJWKSet(new URL(FIREBASE_JWKS_URL));
  return remoteKeys;
}

/**
 * Verifies signature, expiry, issuer and audience for this Firebase project
 * and returns who it is. Throws when anything is wrong. `keys` is only for tests.
 */
export async function verifyFirebaseToken(
  token: string,
  projectId: string,
  keys: JWTVerifyGetKey = googleKeys(),
): Promise<FirebaseIdentity> {
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ["RS256"],
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error("bad_subject");
  }
  const firebase = (payload["firebase"] ?? {}) as { sign_in_provider?: unknown };
  const text = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
  return {
    uid: payload.sub,
    email: text(payload["email"]),
    emailVerified: payload["email_verified"] === true,
    name: text(payload["name"]),
    picture: text(payload["picture"]),
    provider: text(firebase.sign_in_provider),
  };
}
