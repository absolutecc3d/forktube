# Vercel and Firebase

The website runs on [Vercel](https://vercel.com/) and people sign in with
[Firebase Authentication](https://firebase.google.com/docs/auth). The data stays in
Supabase Postgres, files stay in Cloudflare R2 and the encoder worker stays on its own
server (see [`ops/encoder/README.md`](../ops/encoder/README.md)): it needs a long
running ffmpeg, which a Vercel function cannot do.

## How sign in works

Firebase proves who someone is. Right after, the server swaps the Firebase ID token for
the normal Supabase session cookie, so row level security, the RPCs and every other
route keep working unchanged:

1. The browser signs in with Firebase (email and password, or Google in a pop-up).
2. It sends the Firebase ID token to `POST /api/auth/firebase`.
3. The server checks the token against Google's public keys (no service account needed),
   refuses an unverified email, finds or makes the Supabase account with that email,
   and starts its session. The code is in `app/api/auth/firebase/route.ts` and
   `lib/firebase/`.

Accounts are matched by the **verified email**, so nobody gets a second account and
people who signed up before the switch keep theirs.

## 1. Firebase

1. Create a project in the [Firebase console](https://console.firebase.google.com/).
   The free Spark plan is enough: Authentication does not need Blaze.
2. **Authentication > Sign-in method**: switch on **Email/Password** and **Google**.
3. **Authentication > Settings > Authorized domains**: add your Vercel domain
   (`<project>.vercel.app`) and your own domain. Sign in is refused on any other.
4. **Project settings > Your apps**: add a **Web** app and copy its config into the
   settings below. All of them are public by design.
5. Optional: **Authentication > Templates** to put your own name on the verification and
   password reset emails. Email sign up needs the person to open the verification link
   before the first sign in.

## 2. Supabase

Set the database up as in the README (migrations, `pg_cron`). Two things change:

- The **secret key** (Project settings > API keys) is now needed by the website to make
  sessions: it becomes `SUPABASE_SERVICE_ROLE_KEY`. It never goes in a `NEXT_PUBLIC_`
  setting. Anyone who reads it can read and change the whole database.
- Supabase no longer sends sign in emails, Firebase does. Authentication > URL
  Configuration is only used by Settings > Add an email (Sign in with Yapin' accounts).

## 3. Vercel

1. **Add New > Project**, import the repository. The framework is picked up from
   `vercel.json`; Node 22 or newer.
2. Add these under **Settings > Environment Variables**:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | the secret key (server only) |
   | `NEXT_PUBLIC_FIREBASE_API_KEY` | from the Firebase web app |
   | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | from the Firebase web app |
   | `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | optional, defaults to `<project id>.firebaseapp.com` |
   | `NEXT_PUBLIC_FIREBASE_APP_ID` | optional |
   | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | uploads |
   | `MEDIA_PUBLIC_URL` | see below |
   | `SITE_URL` | your public address |

3. Deploy. Pushing the production branch deploys again. `/api/version` shows the commit.
4. Put the function region close to your Supabase region (**Settings > Functions**).

**Set `MEDIA_PUBLIC_URL`.** Without it the player streams video through `/api/media`, which
means every video byte goes through a Vercel function. Connect a public domain to the R2
bucket and set it, as described in "Watch page" in [`features.md`](features.md).

## Moving existing accounts

- **Google** accounts work straight away: the email matches.
- **Email and password** accounts: Firebase has no copy of the password yet. Either let
  people use **Forgot password?** on the sign in page, or import them with their hashes
  (Supabase stores bcrypt hashes in `auth.users.encrypted_password`) using
  `firebase auth:import --hash-algo=BCRYPT`. See Firebase's
  [guide to migrating users](https://firebase.google.com/docs/auth/admin/import-users).
- **Sign in with Yapin'** accounts are not affected: that route still makes Supabase
  sessions itself.

## Docker

The Docker image and the Hetzner guide in [`ops/app/README.md`](../ops/app/README.md) still
work. They need the same Firebase settings.
