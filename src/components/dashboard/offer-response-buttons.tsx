"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { respondToOfferAction } from "@/actions/decisions";
import { Button } from "@/components/ui/button";

interface OfferResponseButtonsProps {
  applicationId: string;
  clubName: string;
  positionTitle: string;
  pickOnePolicy: boolean;
  offerExpiresAtIso: string | null;
}

export function OfferResponseButtons({
  applicationId,
  clubName,
  positionTitle,
  pickOnePolicy,
  offerExpiresAtIso,
}: OfferResponseButtonsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function respond(response: "ACCEPT" | "DECLINE") {
    setFeedback(null);
    startTransition(async () => {
      const res = await respondToOfferAction({ applicationId, response });
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.error ?? "Could not process offer response.",
        });
        return;
      }
      setFeedback({ ok: true, message: res.message ?? "Updated." });
      router.refresh();
    });
  }

  return (
    <div className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50/80 p-3 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="font-semibold text-emerald-900 dark:text-emerald-200">
            Offer Extended: {positionTitle} at {clubName}
          </p>
          {offerExpiresAtIso && (
            <p className="text-emerald-800 dark:text-emerald-300">
              Respond before{" "}
              {new Date(offerExpiresAtIso).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              IST
            </p>
          )}
          {pickOnePolicy && (
            <p className="text-amber-800 dark:text-amber-300">
              Single-role offer policy: accepting this offer automatically
              declines any other pending offers from this drive.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={() => respond("ACCEPT")}
          >
            {isPending ? "Processing..." : "Accept Offer"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPending}
            onClick={() => respond("DECLINE")}
          >
            Decline
          </Button>
        </div>
      </div>

      {feedback && (
        <p
          className={`mt-2 font-medium ${
            feedback.ok
              ? "text-emerald-800 dark:text-emerald-200"
              : "text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
