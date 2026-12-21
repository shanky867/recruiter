"use client";

import { useActionState } from "react";
import { pesuLoginAction, type AuthActionState } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: AuthActionState = {};

export function PesuLoginForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, pending] = useActionState(
    pesuLoginAction,
    INITIAL_STATE,
  );

  return (
    <div className="mx-auto max-w-sm py-12 sm:py-20">
      <div className="mb-8 space-y-2 text-center">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)] text-sm font-bold text-[var(--accent-fg)]">
          P
        </span>
        <h1 className="pt-2 text-2xl font-semibold tracking-tight text-[var(--fg)]">
          Sign in to PESU Clubs
        </h1>
        <p className="text-sm text-[var(--fg-muted)]">
          Use your PESU Academy credentials.
        </p>
      </div>

      <form
        action={formAction}
        className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6"
      >
        <input type="hidden" name="next" value={nextPath} />

        {state.error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
          >
            {state.error}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="username">SRN, PRN, or Email</Label>
          <Input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            required
            placeholder="PES1UG25CS527"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">PESU Academy Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-[11px] leading-relaxed text-[var(--fg-muted)]">
          <input
            type="checkbox"
            name="dpdpConsent"
            defaultChecked
            required
            className="mt-0.5 h-3.5 w-3.5 rounded accent-[var(--accent)]"
          />
          <span>
            I consent to storing my PESU profile details under the India DPDP
            Act 2023.
          </span>
        </label>

        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Verifying..." : "Continue with PESU Auth"}
        </Button>
      </form>

      <p className="mt-5 text-center text-[11px] leading-relaxed text-[var(--fg-subtle)]">
        Verified live via{" "}
        <a
          href="https://github.com/pesu-dev/auth"
          target="_blank"
          rel="noreferrer"
          className="underline decoration-[var(--border-strong)] underline-offset-2 hover:text-[var(--fg-muted)]"
        >
          pesu-dev/auth
        </a>
        . Your password is never stored or logged.
      </p>
    </div>
  );
}
