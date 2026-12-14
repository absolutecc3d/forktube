"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { signInWithGoogle } from "@/lib/firebase/client";
import { GoogleIcon } from "../icons";

/**
 * Google sign in through Firebase Auth, in a pop-up window. When it is done
 * the server swaps the Firebase token for the Supabase session.
 */
export function GoogleButton({ label, next }: { label: string; next: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    const result = await signInWithGoogle();
    if (!result.ok) {
      setBusy(false);
      return setError(result.error || null);
    }
    router.push(result.onboarded ? next : `/welcome?next=${encodeURIComponent(next)}`);
    router.refresh();
  }

  return (
    <div>
      <button
        type="button"
        onClick={start}
        disabled={busy}
        className="flex h-10 w-full items-center justify-center gap-3 rounded border border-[#dadce0] bg-surface text-[14px] font-medium text-[#3c4043] hover:bg-[#f8faff] disabled:opacity-60 dark:border-[#5f6368] dark:text-[#e8eaed] dark:hover:bg-hover"
      >
        <GoogleIcon className="h-[18px] w-[18px]" />
        {label}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-[12px] text-error">
          {error}
        </p>
      )}
    </div>
  );
}
