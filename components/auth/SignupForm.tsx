"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  PASSWORD_MIN,
  accountErrorText,
  birthdateProblem,
  normalizeUsername,
} from "@/lib/accounts/validation";
import { signUpWithEmail } from "@/lib/firebase/client";
import { BirthdayFields, birthdayValue, emptyBirthday } from "./BirthdayFields";
import { FieldNote, FormError, OrDivider, TextField } from "./fields";
import { GoogleButton } from "./GoogleButton";
import { YapinButton } from "./YapinButton";
import { useUsernameCheck, usernameNote } from "./useUsernameCheck";

export function SignupForm({ next, yapin = false }: { next: string; yapin?: boolean }) {
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [birthday, setBirthday] = useState(emptyBirthday);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const status = useUsernameCheck(username);

  const birthdate = birthdayValue(birthday);
  const ageProblem = birthday.year.length === 4 ? birthdateProblem(birthdate) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const name = normalizeUsername(username);
    if (status.state === "invalid" || status.state === "taken") return setError(usernameNote(status).error!);
    if (password.length < PASSWORD_MIN) return setError(`Use ${PASSWORD_MIN} or more characters for your password.`);
    const problem = birthdateProblem(birthdate);
    if (problem) return setError(accountErrorText(problem));

    setBusy(true);

    // Firebase sends the confirm link. The first sign in after it is opened
    // makes the account (the username and birthday ride along, and the
    // database trigger refuses under 13 right away).
    const result = await signUpWithEmail(email.trim(), password, { username: name, birthdate });
    setBusy(false);
    if (!result.ok) return setError(accountErrorText(result.error));
    setSentTo(email.trim());
  }

  if (sentTo) {
    return (
      <div className="space-y-4 text-[14px] leading-5 text-text">
        <p>
          We sent a link to <strong>{sentTo}</strong>. Open it on this device, then sign in to finish
          creating your account.
        </p>
        <p className="text-text-2">No email after a few minutes? Check your spam folder.</p>
      </div>
    );
  }

  const note = usernameNote(status);

  return (
    <>
      <GoogleButton label="Sign up with Google" next={next} />
      {yapin && <YapinButton next={next} />}
      <OrDivider />
      <form onSubmit={submit} className="space-y-5" noValidate>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={25}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          hint={note.hint}
          error={note.error}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={`Use ${PASSWORD_MIN} or more characters`}
        />
        <div>
          <BirthdayFields value={birthday} onChange={setBirthday} />
          <FieldNote
            hint="You must be 13 or older. Your birthday is never shown to anyone."
            error={ageProblem ? accountErrorText(ageProblem) : null}
          />
        </div>
        <FormError message={error} />
        <div className="flex items-center justify-between pt-4">
          <Link
            href={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`}
            className="-ml-2 rounded px-2 py-2 text-[14px] font-medium text-[var(--link)] hover:bg-hover"
          >
            Sign in instead
          </Link>
          <button
            type="submit"
            disabled={busy || !email || !username || !password || !birthdate}
            className="btn-blue !normal-case rounded"
          >
            {busy ? "Creating account" : "Create account"}
          </button>
        </div>
      </form>
    </>
  );
}
