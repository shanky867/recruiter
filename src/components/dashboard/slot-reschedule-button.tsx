"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { requestSlotRescheduleAction } from "@/actions/interviews";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SlotRescheduleButton({ slotId }: { slotId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await requestSlotRescheduleAction({ slotId, reason });
      if (!res.ok) {
        setError(res.error ?? "Failed to request reschedule.");
        return;
      }
      setOpen(false);
      setReason("");
      router.refresh();
    });
  }

  if (!open) {
    return (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => setOpen(true)}
      >
        Unavailable — Request New Slot
      </Button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900"
    >
      <Input
        required
        minLength={5}
        maxLength={500}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason & preferred timing (min 5 chars)..."
        className="h-8 min-w-60 flex-1 text-xs"
      />
      <Button type="submit" size="sm" disabled={isPending}>
        {isPending ? "Sending..." : "Submit Request"}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => {
          setOpen(false);
          setError(null);
        }}
      >
        Cancel
      </Button>
      {error && <p className="w-full text-xs text-red-600">{error}</p>}
    </form>
  );
}
