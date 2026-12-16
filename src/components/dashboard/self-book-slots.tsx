"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bookSlotOfferAction } from "@/actions/self-booking";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface CandidateOpenSlotOption {
  offerId: string;
  mode: string;
  startsAtIso: string;
  venueRoom: string | null;
}

export function SelfBookSlots({
  applicationId,
  offers,
}: {
  applicationId: string;
  offers: CandidateOpenSlotOption[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (offers.length === 0) return null;

  function handleBook(offerId: string) {
    setError(null);
    startTransition(async () => {
      const res = await bookSlotOfferAction({ applicationId, offerId });
      if (!res.ok) {
        setError(res.error ?? "Failed to book slot.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 text-xs dark:border-indigo-900 dark:bg-indigo-950/30">
      <p className="font-semibold text-indigo-950 dark:text-indigo-200">
        Self-Book an Interview Slot ({offers.length} available)
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {offers.map((o) => (
          <div
            key={o.offerId}
            className="flex items-center gap-2 rounded-md border border-indigo-200 bg-white px-2.5 py-1.5 dark:border-indigo-800 dark:bg-slate-900"
          >
            <Badge variant="outline">{o.mode}</Badge>
            <span>
              {new Date(o.startsAtIso).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              IST
              {o.venueRoom ? ` · ${o.venueRoom}` : ""}
            </span>
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={() => handleBook(o.offerId)}
            >
              {isPending ? "Booking..." : "Book Slot"}
            </Button>
          </div>
        ))}
      </div>
      {error && <p className="mt-2 font-medium text-red-600">{error}</p>}
    </div>
  );
}
