// Firebase sign in: the settings, and the ID token check with a made up signing
// key instead of Google's (no network).
import assert from "node:assert/strict";
import { test } from "node:test";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { readFirebaseConfig } from "../lib/firebase/env.ts";
import { verifyFirebaseToken } from "../lib/firebase/verify.ts";

const PROJECT = "made-up-project";

// Settings -------------------------------------------------------------------------------

test("the Firebase settings need an API key and a project id", () => {
  assert.equal(readFirebaseConfig({}), null);
  assert.equal(readFirebaseConfig({ NEXT_PUBLIC_FIREBASE_API_KEY: "k" }), null);
  assert.equal(readFirebaseConfig({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT }), null);
  assert.equal(readFirebaseConfig({ NEXT_PUBLIC_FIREBASE_API_KEY: " ", NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT }), null);
});

test("the auth domain defaults to the project's firebaseapp.com address", () => {
  const env = { NEXT_PUBLIC_FIREBASE_API_KEY: " key ", NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT };
  assert.deepEqual(readFirebaseConfig(env), { apiKey: "key", projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com`, appId: null });
  assert.equal(
    readFirebaseConfig({ ...env, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "login.example.com", NEXT_PUBLIC_FIREBASE_APP_ID: "1:2:web:3" }).authDomain,
    "login.example.com",
  );
});

test("a project id that is not a project id is refused", () => {
  assert.equal(readFirebaseConfig({ NEXT_PUBLIC_FIREBASE_API_KEY: "k", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "a/b" }), null);
});

// ID tokens ------------------------------------------------------------------------------

async function signer() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const keys = createLocalJWKSet({ keys: [jwk] });
  const sign = (claims = {}, { aud = PROJECT, iss = `https://securetoken.google.com/${PROJECT}`, exp = "1h", sub = "uid-123" } = {}) =>
    new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(iss).setAudience(aud).setSubject(sub).setIssuedAt().setExpirationTime(exp).sign(privateKey);
  return { keys, sign };
}

test("a good token gives the identity", async () => {
  const { keys, sign } = await signer();
  const token = await sign({ email: "a@example.com", email_verified: true, name: "Ada", picture: "https://x.test/a.png", firebase: { sign_in_provider: "google.com" } });
  assert.deepEqual(await verifyFirebaseToken(token, PROJECT, keys), {
    uid: "uid-123",
    email: "a@example.com",
    emailVerified: true,
    name: "Ada",
    picture: "https://x.test/a.png",
    provider: "google.com",
  });
});

test("an email that is not verified says so", async () => {
  const { keys, sign } = await signer();
  const id = await verifyFirebaseToken(await sign({ email: "a@example.com", email_verified: false }), PROJECT, keys);
  assert.equal(id.emailVerified, false);
  assert.equal((await verifyFirebaseToken(await sign({ email: "a@example.com" }), PROJECT, keys)).emailVerified, false);
});

test("a token for another project, another issuer or past its time is refused", async () => {
  const { keys, sign } = await signer();
  await assert.rejects(verifyFirebaseToken(await sign({}, { aud: "other-project" }), PROJECT, keys));
  await assert.rejects(verifyFirebaseToken(await sign({}, { iss: "https://securetoken.google.com/other-project" }), PROJECT, keys));
  await assert.rejects(verifyFirebaseToken(await sign({}, { iss: "https://evil.test" }), PROJECT, keys));
  const past = Math.floor(Date.now() / 1000) - 3600;
  await assert.rejects(verifyFirebaseToken(await sign({}, { exp: past }), PROJECT, keys));
});

test("a token signed with someone else's key, or not a token at all, is refused", async () => {
  const mine = await signer();
  const theirs = await signer();
  await assert.rejects(verifyFirebaseToken(await theirs.sign({ email: "a@example.com" }), PROJECT, mine.keys));
  await assert.rejects(verifyFirebaseToken("not-a-token", PROJECT, mine.keys));
});

test("a token with no subject is refused", async () => {
  const { keys, sign } = await signer();
  await assert.rejects(verifyFirebaseToken(await sign({}, { sub: "" }), PROJECT, keys));
});
