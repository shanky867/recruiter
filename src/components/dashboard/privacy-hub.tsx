"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteMyAccountAction } from "@/actions/privacy";
import { Badge } from "@/components/ui/badge";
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

interface PrivacyHubProps {
  fullName: string;
  srn: string | null;
  email: string;
  dpdpConsentAtIso: string;
  applicationCount: number;
  membershipCount: number;
  isImpersonating: boolean;
}

export function PrivacyHub({
  fullName,
  srn,
  email,
  dpdpConsentAtIso,
  applicationCount,
  membershipCount,
  isImpersonating,
}: PrivacyHubProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await deleteMyAccountAction({ confirmation });
      if (!res.ok) {
        setError(res.error ?? "Account anonymization failed.");
        return;
      }
      router.push("/");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>India DPDP Consent &amp; Data Footprint</CardTitle>
              <CardDescription>
                Summary of personal data held by PESU Club Portal for{" "}
                {fullName}.
              </CardDescription>
            </div>
            <Badge variant="success">Consent Recorded</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <p className="text-xs text-slate-500">Identity</p>
              <p className="mt-1 font-semibold">{fullName}</p>
              <p className="text-xs text-slate-500">
                {srn ?? "No SRN"} · {email}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <p className="text-xs text-slate-500">DPDP Consent Recorded</p>
              <p className="mt-1 font-semibold">
                {new Date(dpdpConsentAtIso).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  dateStyle: "medium",
                  timeStyle: "short",
                })}{" "}
                IST
              </p>
              <p className="text-xs text-slate-500">
                Non-accepted drive PII eligible for purge 6 months post-archive.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <p className="text-xs text-slate-500">Portal Records</p>
              <p className="mt-1 font-semibold">
                {applicationCount} application(s) · {membershipCount} club
                membership(s)
              </p>
              <p className="text-xs text-slate-500">
                Confidential interviewer notes are excluded from downloads.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4 dark:bg-slate-900">
            <div>
              <p className="font-medium">Download My Data (JSON)</p>
              <p className="text-xs text-slate-500">
                Exports your profile, applications, form answers, scheduled
                slots, and notifications. Logged in the immutable audit trail.
              </p>
            </div>
            {isImpersonating ? (
              <Button type="button" variant="outline" disabled>
                Disabled While Impersonating
              </Button>
            ) : (
              <a href="/api/dpdp/export">
                <Button type="button" variant="outline">
                  Download JSON Export
                </Button>
              </a>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="border-red-300 dark:border-red-900">
        <CardHeader>
          <CardTitle className="text-red-700 dark:text-red-300">
            Delete &amp; Anonymize My Account
          </CardTitle>
          <CardDescription>
            Permanently erases your name, SRN, email, phone number, avatar, and
            application form answers while preserving anonymized aggregate club
            statistics and immutable audit logs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isImpersonating ? (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Self-service account deletion is hard-blocked during Super-Admin
              impersonation.
            </p>
          ) : (
            <form onSubmit={handleDeleteAccount} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="dpdp-confirm">
                  Type <code>DELETE</code>{" "}
                  {srn ? (
                    <>
                      or <code>{srn}</code>
                    </>
                  ) : null}{" "}
                  to confirm permanent anonymization
                </Label>
                <Input
                  id="dpdp-confirm"
                  required
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  placeholder="DELETE"
                  className="max-w-sm"
                />
              </div>

              {error && (
                <p className="text-sm font-medium text-red-600">{error}</p>
              )}

              <Button type="submit" variant="destructive" disabled={isPending}>
                {isPending
                  ? "Anonymizing Account..."
                  : "Permanently Anonymize My Account"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
