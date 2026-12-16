"use client";

import { useActionState } from "react";
import { MessageBar, MessageBarBody } from "@fluentui/react-components";
import { pesuLoginAction, type AuthActionState } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: AuthActionState = {};

export function PesuLoginForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, pending] = useActionState(
    pesuLoginAction,
    INITIAL_STATE,
  );

  return (
    <div className="mx-auto max-w-md py-10">
      <Card>
        <CardHeader>
          <CardTitle>Sign in with PESU Academy</CardTitle>
          <CardDescription>
            Authenticate directly using your PESU SRN / PRN / email and PESU
            Academy password. Your profile is synced automatically on login.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="space-y-4">
            <input type="hidden" name="next" value={nextPath} />

            {state.error && (
              <MessageBar intent="error">
                <MessageBarBody>{state.error}</MessageBarBody>
              </MessageBar>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="username">PESU SRN, PRN, or Email</Label>
              <Input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                required
                placeholder="PES1UG25CS527 or PRN"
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

            <label className="flex items-start gap-2 rounded-md border border-[var(--colorNeutralStroke2)] bg-[var(--colorNeutralBackground2)] p-3 text-xs text-[var(--colorNeutralForeground2)]">
              <input
                type="checkbox"
                name="dpdpConsent"
                defaultChecked
                required
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                I consent to storing my PESU profile details (name, SRN, campus,
                branch, semester, email) for club recruitment and events under the
                India DPDP Act 2023.
              </span>
            </label>

            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Verifying with PESU Academy..." : "Sign in with PESU Auth"}
            </Button>

            <p className="rounded-md bg-[var(--colorNeutralBackground3)] p-2.5 text-xs text-[var(--colorNeutralForeground3)]">
              Powered by open-source{" "}
              <a
                href="https://github.com/pesu-dev/auth"
                target="_blank"
                rel="noreferrer"
                className="text-[var(--colorBrandForeground1)] hover:underline"
              >
                pesu-dev/auth
              </a>
              . Your PESU Academy password is verified live and never stored or
              logged.
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
