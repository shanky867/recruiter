"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  applications,
  clubs,
  drivePositions,
  driveRounds,
  interviewSlots,
  notifications,
  roundSlotOffers,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import {
  assertNotImpersonating,
  getUserClubAccess,
  isActiveDriveApplicant,
} from "@/lib/rbac/server";
import {
  generateJitsiRoomUrl,
  parseSlotConflictError,
} from "@/lib/recruitment/jitsi";
import { httpsUrlSchema } from "@/lib/security/validators";

export interface SelfBookingResult {
  ok: boolean;
  error?: string;
  message?: string;
  offerId?: string;
}

const publishOfferSchema = z.object({
  clubId: z.string().uuid(),
  clubSlug: z.string().min(1),
  roundId: z.string().uuid(),
  interviewerUserId: z.string().uuid().optional(),
  mode: z.enum(["ONLINE", "OFFLINE"]),
  startsAtIso: z.string().min(1),
  durationMinutes: z.coerce.number().int().min(5).max(240),
  venueRoom: z.string().trim().max(160).optional().default(""),
  meetingUrl: z.string().trim().max(500).optional().default(""),
  useJitsi: z.boolean().optional().default(true),
});

export async function publishSlotOfferAction(input: {
  clubId: string;
  clubSlug: string;
  roundId: string;
  interviewerUserId?: string;
  mode: "ONLINE" | "OFFLINE";
  startsAtIso: string;
  durationMinutes: number;
  venueRoom?: string;
  meetingUrl?: string;
  useJitsi?: boolean;
}): Promise<SelfBookingResult> {
  const parsed = publishOfferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid slot offer input.",
    };
  }
  const data = parsed.data;

  const startsAt = new Date(data.startsAtIso);
  if (Number.isNaN(startsAt.getTime())) {
    return { ok: false, error: "Invalid start date/time." };
  }
  const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000);

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  const [row] = await dbAdmin
    .select({
      round: driveRounds,
      position: drivePositions,
      club: clubs,
    })
    .from(driveRounds)
    .innerJoin(drivePositions, eq(driveRounds.positionId, drivePositions.id))
    .innerJoin(clubs, eq(driveRounds.clubId, clubs.id))
    .where(
      and(
        eq(driveRounds.id, data.roundId),
        eq(driveRounds.clubId, data.clubId),
      ),
    )
    .limit(1);

  if (!row) return { ok: false, error: "Round not found." };

  if (await isActiveDriveApplicant(ctx.effectiveUserId, row.round.driveId)) {
    return {
      ok: false,
      error: "Blocked by active-applicant Conflict of Interest isolation.",
    };
  }

  const access = await getUserClubAccess(ctx.effectiveUserId, data.clubId);
  if (!access) return { ok: false, error: "Active club membership required." };

  const targetInterviewerId = data.interviewerUserId || ctx.effectiveUserId;
  const canAll = hasEffectivePermission(
    access,
    "interview.schedule.all",
    row.position.domainId,
  );
  const canSelf = hasEffectivePermission(
    access,
    "interview.schedule.assigned",
    row.position.domainId,
  );

  if (targetInterviewerId !== ctx.effectiveUserId) {
    if (!canAll) {
      return {
        ok: false,
        error: "Missing interview.schedule.all to publish slots for others.",
      };
    }
    const targetAccess = await getUserClubAccess(
      targetInterviewerId,
      data.clubId,
    );
    if (!targetAccess) {
      return { ok: false, error: "Selected panelist is not an active member." };
    }
    if (await isActiveDriveApplicant(targetInterviewerId, row.round.driveId)) {
      return {
        ok: false,
        error: "Selected panelist has an active application in this drive.",
      };
    }
  } else if (!canSelf && !canAll) {
    return { ok: false, error: "Missing permission to publish slot offers." };
  }

  let finalUrl: string | null = null;
  let finalVenue: string | null = null;
  let isJitsi = false;

  if (data.mode === "ONLINE") {
    if (data.useJitsi) {
      finalUrl = generateJitsiRoomUrl(row.club.slug);
      isJitsi = true;
    } else {
      const check = httpsUrlSchema.safeParse(data.meetingUrl);
      if (!check.success) {
        return {
          ok: false,
          error: "Provide a valid https:// meeting URL or use Jitsi.",
        };
      }
      finalUrl = check.data;
    }
  } else {
    if (data.venueRoom.trim().length < 2) {
      return { ok: false, error: "Venue / room is required for offline slots." };
    }
    finalVenue = data.venueRoom.trim();
  }

  const [created] = await dbAdmin
    .insert(roundSlotOffers)
    .values({
      clubId: data.clubId,
      roundId: row.round.id,
      interviewerUserId: targetInterviewerId,
      mode: data.mode,
      startsAt,
      endsAt,
      venueRoom: finalVenue,
      meetingUrl: finalUrl,
      isJitsi,
      status: "OPEN",
    })
    .returning({ id: roundSlotOffers.id });

  revalidatePath(`/club/${data.clubSlug}/interviews`);
  revalidatePath("/dashboard");
  return {
    ok: true,
    offerId: created.id,
    message: "Published open self-booking slot.",
  };
}

export async function cancelSlotOfferAction(input: {
  clubId: string;
  clubSlug: string;
  offerId: string;
}): Promise<SelfBookingResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  const [row] = await dbAdmin
    .select({
      offer: roundSlotOffers,
      position: drivePositions,
      driveId: driveRounds.driveId,
    })
    .from(roundSlotOffers)
    .innerJoin(driveRounds, eq(roundSlotOffers.roundId, driveRounds.id))
    .innerJoin(drivePositions, eq(driveRounds.positionId, drivePositions.id))
    .where(
      and(
        eq(roundSlotOffers.id, input.offerId),
        eq(roundSlotOffers.clubId, input.clubId),
      ),
    )
    .limit(1);

  if (!row) return { ok: false, error: "Slot offer not found." };
  if (row.offer.status !== "OPEN") {
    return { ok: false, error: "Only OPEN slot offers can be cancelled." };
  }

  if (await isActiveDriveApplicant(ctx.effectiveUserId, row.driveId)) {
    return {
      ok: false,
      error: "Blocked by active-applicant Conflict of Interest isolation.",
    };
  }

  const access = await getUserClubAccess(ctx.effectiveUserId, input.clubId);
  if (!access) return { ok: false, error: "Active membership required." };

  const canAll = hasEffectivePermission(
    access,
    "interview.schedule.all",
    row.position.domainId,
  );
  const canOwn =
    row.offer.interviewerUserId === ctx.effectiveUserId &&
    hasEffectivePermission(
      access,
      "interview.schedule.assigned",
      row.position.domainId,
    );

  if (!canAll && !canOwn) {
    return { ok: false, error: "Missing permission to cancel this slot offer." };
  }

  await dbAdmin
    .update(roundSlotOffers)
    .set({ status: "CANCELLED" })
    .where(eq(roundSlotOffers.id, row.offer.id));

  revalidatePath(`/club/${input.clubSlug}/interviews`);
  revalidatePath("/dashboard");
  return { ok: true, message: "Slot offer cancelled." };
}

export async function bookSlotOfferAction(input: {
  applicationId: string;
  offerId: string;
}): Promise<SelfBookingResult> {
  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Self-booking an interview slot");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  try {
    const result = await dbAdmin.transaction(async (tx) => {
      await tx.execute(
        sql`select id from public.round_slot_offers where id = ${input.offerId} for update`,
      );

      const [offer] = await tx
        .select()
        .from(roundSlotOffers)
        .where(eq(roundSlotOffers.id, input.offerId))
        .limit(1);

      if (!offer || offer.status !== "OPEN") {
        return {
          ok: false as const,
          error: "This slot has already been booked or cancelled.",
        };
      }

      const [appRow] = await tx
        .select({
          application: applications,
          clubSlug: clubs.slug,
          clubName: clubs.name,
          positionTitle: drivePositions.title,
          roundName: driveRounds.name,
        })
        .from(applications)
        .innerJoin(clubs, eq(applications.clubId, clubs.id))
        .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
        .innerJoin(driveRounds, eq(driveRounds.id, offer.roundId))
        .where(eq(applications.id, input.applicationId))
        .limit(1);

      if (!appRow) {
        return { ok: false as const, error: "Application not found." };
      }
      if (appRow.application.applicantUserId !== ctx.effectiveUserId) {
        return {
          ok: false as const,
          error: "Only the applicant can book this interview slot.",
        };
      }
      if (appRow.application.currentRoundId !== offer.roundId) {
        return {
          ok: false as const,
          error: "This slot belongs to a different recruitment stage.",
        };
      }
      if (
        !["SUBMITTED", "SHORTLISTED", "WAITLISTED"].includes(
          appRow.application.status,
        )
      ) {
        return {
          ok: false as const,
          error: `Cannot book a slot when application is ${appRow.application.status}.`,
        };
      }

      await tx
        .update(interviewSlots)
        .set({ status: "CANCELLED", updatedAt: new Date() })
        .where(
          and(
            eq(interviewSlots.applicationId, appRow.application.id),
            eq(interviewSlots.roundId, offer.roundId),
            inArray(interviewSlots.status, [
              "SCHEDULED",
              "RESCHEDULE_REQUESTED",
            ]),
          ),
        );

      const [slot] = await tx
        .insert(interviewSlots)
        .values({
          clubId: offer.clubId,
          applicationId: appRow.application.id,
          roundId: offer.roundId,
          applicantUserId: ctx.effectiveUserId,
          interviewerUserId: offer.interviewerUserId,
          mode: offer.mode,
          startsAt: offer.startsAt,
          endsAt: offer.endsAt,
          venueRoom: offer.venueRoom,
          meetingUrl: offer.meetingUrl,
          isJitsi: offer.isJitsi,
          status: "SCHEDULED",
        })
        .returning({ id: interviewSlots.id });

      await tx
        .update(roundSlotOffers)
        .set({
          status: "BOOKED",
          bookedApplicationId: appRow.application.id,
          bookedInterviewSlotId: slot.id,
        })
        .where(eq(roundSlotOffers.id, offer.id));

      await tx.insert(notifications).values({
        userId: offer.interviewerUserId,
        clubId: offer.clubId,
        type: "SELF_BOOKING_CONFIRMED",
        title: `Candidate booked slot (${appRow.roundName})`,
        body: `Slot booked for ${appRow.positionTitle} on ${offer.startsAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST.`,
        actionUrl: `/club/${appRow.clubSlug}/interviews`,
      });

      return { ok: true as const, clubSlug: appRow.clubSlug };
    });

    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidatePath("/dashboard");
    revalidatePath(`/club/${result.clubSlug}/interviews`);
    return {
      ok: true,
      message: "Interview slot booked cleanly! Details appear below.",
    };
  } catch (err) {
    const conflict = parseSlotConflictError(err);
    if (conflict) return { ok: false, error: conflict };
    return { ok: false, error: "Failed to book slot offer." };
  }
}
