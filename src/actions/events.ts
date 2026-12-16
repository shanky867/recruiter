"use server";

import { randomBytes } from "node:crypto";
import { and, count, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  clubMembers,
  clubs,
  EVENT_TYPES,
  eventRegistrations,
  events,
  eventTasks,
  formFields,
  forms,
  memberContributions,
  notifications,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { computeEventCheckinCode, verifyEventCheckinCode } from "@/lib/phase2/checkin-hmac";
import { canRegisterForEvent, parseCheckinPayload } from "@/lib/phase2/events";
import { rupeesInputToPaise } from "@/lib/phase2/finance";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import {
  assertClubPermission,
  assertNotImpersonating,
  getUserClubAccess,
} from "@/lib/rbac/server";
import { validateFormAnswers } from "@/lib/recruitment/form-validator";
import { appendAuditLog } from "@/lib/security/audit";
import { formFieldInputSchema } from "@/lib/security/drive-validators";
import { httpsUrlSchema } from "@/lib/security/validators";
import { generateUuidV7 } from "@/lib/utils/uuidv7";

export interface EventActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  eventId?: string;
}

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

const optionalHttpsUrl = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || httpsUrlSchema.safeParse(v).success,
    "Meeting URL must start with https://",
  );

const upsertEventSchema = z.object({
  clubId: z.string().uuid(),
  clubSlug: z.string().min(1),
  eventId: z.string().uuid().optional(),
  title: z.string().trim().min(3, "Title min 3 chars").max(140),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase alphanumeric/hyphens"),
  eventType: z.enum(EVENT_TYPES),
  visibility: z.enum(["PUBLIC", "INTERNAL"]),
  status: z.enum([
    "DRAFT",
    "PENDING_APPROVAL",
    "PUBLISHED",
    "COMPLETED",
    "CANCELLED",
  ]),
  mode: z.enum(["ONLINE", "OFFLINE", "HYBRID"]),
  startsAtIso: z.string().min(1),
  endsAtIso: z.string().min(1),
  venue: z.string().trim().max(200).optional().default(""),
  meetingUrl: optionalHttpsUrl.optional().default(""),
  capacity: z
    .union([z.coerce.number().int().min(1).max(10000), z.literal("")])
    .optional(),
  budgetRupees: z.string().trim().optional().default("0"),
  description: z.string().trim().max(6000).optional().default(""),
  postEventSummary: z.string().trim().max(6000).optional().default(""),
});

export async function upsertEventAction(input: {
  clubId: string;
  clubSlug: string;
  eventId?: string;
  title: string;
  slug: string;
  eventType: (typeof EVENT_TYPES)[number];
  visibility: "PUBLIC" | "INTERNAL";
  status: "DRAFT" | "PENDING_APPROVAL" | "PUBLISHED" | "COMPLETED" | "CANCELLED";
  mode: "ONLINE" | "OFFLINE" | "HYBRID";
  startsAtIso: string;
  endsAtIso: string;
  venue?: string;
  meetingUrl?: string;
  capacity?: number | "";
  budgetRupees?: string;
  description?: string;
  postEventSummary?: string;
}): Promise<EventActionResult> {
  const parsed = upsertEventSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid event input.",
    };
  }
  const data = parsed.data;

  const startsAt = new Date(data.startsAtIso);
  const endsAt = new Date(data.endsAtIso);
  if (
    Number.isNaN(startsAt.getTime()) ||
    Number.isNaN(endsAt.getTime()) ||
    endsAt.getTime() <= startsAt.getTime()
  ) {
    return { ok: false, error: "End date/time must be after start date/time." };
  }

  const budgetPaise = rupeesInputToPaise(data.budgetRupees || "0");
  if (budgetPaise === null) {
    return { ok: false, error: "Invalid budget amount (INR)." };
  }

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  let access;
  try {
    access = await assertClubPermission(ctx, data.clubId, "event.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const canPublishDirect = hasEffectivePermission(access, "club.settings.edit");
  let finalStatus = data.status;
  if (finalStatus === "PUBLISHED" && !canPublishDirect) {
    // Event managers submit events for Head/Vice-Head approval unless they already hold club.settings.edit
    finalStatus = "PENDING_APPROVAL";
  }

  const capNum =
    typeof data.capacity === "number" && Number.isInteger(data.capacity)
      ? data.capacity
      : null;

  if (data.eventId) {
    const [existing] = await dbAdmin
      .select()
      .from(events)
      .where(and(eq(events.id, data.eventId), eq(events.clubId, data.clubId)))
      .limit(1);

    if (!existing) return { ok: false, error: "Event not found." };

    try {
      await dbAdmin
        .update(events)
        .set({
          title: data.title,
          slug: data.slug,
          eventType: data.eventType,
          visibility: data.visibility,
          status:
            existing.status === "PUBLISHED" && data.status === "PUBLISHED"
              ? "PUBLISHED"
              : finalStatus,
          mode: data.mode,
          startsAt,
          endsAt,
          venue: data.venue || null,
          meetingUrl: data.meetingUrl || null,
          capacity: capNum,
          budgetAllocatedPaise: budgetPaise,
          description: data.description || null,
          postEventSummary: data.postEventSummary || null,
          updatedAt: new Date(),
        })
        .where(eq(events.id, existing.id));
    } catch {
      return { ok: false, error: "Slug already exists in this club." };
    }

    await appendAuditLog({
      clubId: data.clubId,
      actorUserId: ctx.realActorId,
      impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
      action: "event.update",
      targetType: "event",
      targetId: existing.id,
      diffJson: { title: data.title, status: finalStatus },
      ip: await clientIp(),
    });

    revalidatePath(`/club/${data.clubSlug}/events`);
    revalidatePath(`/club/${data.clubSlug}/events/${existing.id}`);
    revalidatePath(`/c/${data.clubSlug}`);
    return {
      ok: true,
      eventId: existing.id,
      message:
        finalStatus === "PENDING_APPROVAL" && data.status === "PUBLISHED"
          ? "Saved and submitted for Head/Vice-Head approval."
          : "Event updated.",
    };
  }

  const secret = randomBytes(24).toString("hex");
  try {
    const [created] = await dbAdmin.transaction(async (tx) => {
      const [ev] = await tx
        .insert(events)
        .values({
          id: generateUuidV7(),
          clubId: data.clubId,
          title: data.title,
          slug: data.slug,
          eventType: data.eventType,
          visibility: data.visibility,
          status: finalStatus,
          mode: data.mode,
          startsAt,
          endsAt,
          venue: data.venue || null,
          meetingUrl: data.meetingUrl || null,
          capacity: capNum,
          budgetAllocatedPaise: budgetPaise,
          description: data.description || null,
          postEventSummary: data.postEventSummary || null,
          checkinSecret: secret,
          approvedBy: finalStatus === "PUBLISHED" ? ctx.effectiveUserId : null,
          approvedAt: finalStatus === "PUBLISHED" ? new Date() : null,
          createdBy: ctx.effectiveUserId,
        })
        .returning({ id: events.id });

      await tx.insert(forms).values({
        clubId: data.clubId,
        ownerType: "EVENT",
        ownerId: ev.id,
        title: `${data.title} Registration Form`,
      });

      return [ev];
    });

    await appendAuditLog({
      clubId: data.clubId,
      actorUserId: ctx.realActorId,
      impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
      action: "event.create",
      targetType: "event",
      targetId: created.id,
      diffJson: { title: data.title, slug: data.slug, status: finalStatus },
      ip: await clientIp(),
    });

    revalidatePath(`/club/${data.clubSlug}/events`);
    revalidatePath(`/c/${data.clubSlug}`);
    return {
      ok: true,
      eventId: created.id,
      message:
        finalStatus === "PENDING_APPROVAL"
          ? "Event created and sent for Head/Vice-Head approval."
          : `Created event "${data.title}".`,
    };
  } catch {
    return {
      ok: false,
      error: "Could not create event (slug may already exist).",
    };
  }
}

export async function approveEventAction(input: {
  clubId: string;
  clubSlug: string;
  eventId: string;
}): Promise<EventActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "club.settings.edit");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [ev] = await dbAdmin
    .select()
    .from(events)
    .where(and(eq(events.id, input.eventId), eq(events.clubId, input.clubId)))
    .limit(1);

  if (!ev) return { ok: false, error: "Event not found." };

  const now = new Date();
  await dbAdmin
    .update(events)
    .set({
      status: "PUBLISHED",
      approvedBy: ctx!.effectiveUserId,
      approvedAt: now,
      updatedAt: now,
    })
    .where(eq(events.id, ev.id));

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "event.approve",
    targetType: "event",
    targetId: ev.id,
    diffJson: { title: ev.title },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${input.clubSlug}/events`);
  revalidatePath(`/club/${input.clubSlug}/events/${ev.id}`);
  revalidatePath(`/c/${input.clubSlug}`);
  return { ok: true, message: `Approved & published "${ev.title}".` };
}

export async function saveEventFormFieldsAction(input: {
  clubId: string;
  clubSlug: string;
  eventId: string;
  formId: string;
  fields: unknown[];
}): Promise<EventActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "event.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [formRow] = await dbAdmin
    .select()
    .from(forms)
    .where(
      and(
        eq(forms.id, input.formId),
        eq(forms.clubId, input.clubId),
        eq(forms.ownerType, "EVENT"),
        eq(forms.ownerId, input.eventId),
      ),
    )
    .limit(1);

  if (!formRow) return { ok: false, error: "Event registration form not found." };

  const parsedFields: z.infer<typeof formFieldInputSchema>[] = [];
  for (let i = 0; i < input.fields.length; i += 1) {
    const res = formFieldInputSchema.safeParse({
      ...(input.fields[i] as Record<string, unknown>),
      positionId: null,
      sortOrder: i,
    });
    if (!res.success) {
      return {
        ok: false,
        error: `Field #${i + 1}: ${res.error.issues[0]?.message ?? "Invalid field"}`,
      };
    }
    parsedFields.push(res.data);
  }

  await dbAdmin.transaction(async (tx) => {
    await tx.delete(formFields).where(eq(formFields.formId, formRow.id));
    if (parsedFields.length > 0) {
      await tx.insert(formFields).values(
        parsedFields.map((f, idx) => ({
          id: f.id ?? generateUuidV7(),
          formId: formRow.id,
          positionId: null,
          fieldType: f.fieldType,
          label: f.label,
          helpText: f.helpText || null,
          isRequired: f.isRequired,
          optionsJson: f.optionsJson ?? null,
          validationJson: f.validationJson ?? null,
          sortOrder: idx,
        })),
      );
    }
  });

  revalidatePath(`/club/${input.clubSlug}/events/${input.eventId}`);
  revalidatePath(`/c/${input.clubSlug}`);
  return { ok: true, message: "Event registration form saved." };
}

export async function upsertEventTaskAction(input: {
  clubId: string;
  clubSlug: string;
  eventId: string;
  title: string;
  assigneeUserId?: string | null;
  dueAtIso?: string;
}): Promise<EventActionResult> {
  const cleanTitle = input.title.trim();
  if (cleanTitle.length < 2 || cleanTitle.length > 200) {
    return { ok: false, error: "Task title must be 2–200 characters." };
  }

  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "event.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const dueAt =
    input.dueAtIso && input.dueAtIso.trim() ? new Date(input.dueAtIso) : null;
  if (dueAt && Number.isNaN(dueAt.getTime())) {
    return { ok: false, error: "Invalid task due date." };
  }

  await dbAdmin.insert(eventTasks).values({
    clubId: input.clubId,
    eventId: input.eventId,
    title: cleanTitle,
    assigneeUserId: input.assigneeUserId || null,
    dueAt,
    createdBy: ctx!.effectiveUserId,
  });

  revalidatePath(`/club/${input.clubSlug}/events/${input.eventId}`);
  return { ok: true, message: "Task added." };
}

export async function toggleEventTaskAction(input: {
  clubId: string;
  clubSlug: string;
  taskId: string;
  isCompleted: boolean;
}): Promise<EventActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "event.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [task] = await dbAdmin
    .select()
    .from(eventTasks)
    .where(
      and(eq(eventTasks.id, input.taskId), eq(eventTasks.clubId, input.clubId)),
    )
    .limit(1);

  if (!task) return { ok: false, error: "Task not found." };

  const now = new Date();
  await dbAdmin.transaction(async (tx) => {
    await tx
      .update(eventTasks)
      .set({
        isCompleted: input.isCompleted,
        completedAt: input.isCompleted ? now : null,
      })
      .where(eq(eventTasks.id, task.id));

    if (input.isCompleted && !task.isCompleted && task.assigneeUserId) {
      await tx.insert(memberContributions).values({
        clubId: input.clubId,
        userId: task.assigneeUserId,
        eventId: task.eventId,
        kind: "TASK_COMPLETED",
        points: 10,
        note: `Completed event task: ${task.title}`,
        recordedBy: ctx!.effectiveUserId,
      });
    }
  });

  revalidatePath(`/club/${input.clubSlug}/events/${task.eventId}`);
  revalidatePath(`/club/${input.clubSlug}/members`);
  return { ok: true };
}

export async function deleteEventTaskAction(input: {
  clubId: string;
  clubSlug: string;
  taskId: string;
}): Promise<EventActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "event.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [deleted] = await dbAdmin
    .delete(eventTasks)
    .where(
      and(eq(eventTasks.id, input.taskId), eq(eventTasks.clubId, input.clubId)),
    )
    .returning({ eventId: eventTasks.eventId });

  if (deleted) {
    revalidatePath(`/club/${input.clubSlug}/events/${deleted.eventId}`);
  }
  return { ok: true };
}

export async function registerForEventAction(input: {
  eventId: string;
  answers: Record<string, unknown>;
}): Promise<EventActionResult> {
  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Registering for an event");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [evRow] = await dbAdmin
    .select({
      event: events,
      clubSlug: clubs.slug,
      clubName: clubs.name,
    })
    .from(events)
    .innerJoin(clubs, eq(events.clubId, clubs.id))
    .where(eq(events.id, input.eventId))
    .limit(1);

  if (!evRow) return { ok: false, error: "Event not found." };

  const [existingReg] = await dbAdmin
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventId, evRow.event.id),
        eq(eventRegistrations.userId, ctx.effectiveUserId),
      ),
    )
    .limit(1);

  if (existingReg && existingReg.status !== "CANCELLED") {
    return {
      ok: false,
      error: `You are already registered (${existingReg.status}).`,
    };
  }

  const access = await getUserClubAccess(ctx.effectiveUserId, evRow.event.clubId);
  const [regCountRow] = await dbAdmin
    .select({ total: count() })
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventId, evRow.event.id),
        inArray(eventRegistrations.status, ["REGISTERED", "ATTENDED"]),
      ),
    );

  const check = canRegisterForEvent({
    status: evRow.event.status,
    visibility: evRow.event.visibility,
    isClubMember: Boolean(access),
    capacity: evRow.event.capacity,
    registeredCount: Number(regCountRow?.total ?? 0),
    endsAt: evRow.event.endsAt,
    now: new Date(),
  });
  if (!check.ok || !check.assignedStatus) {
    return { ok: false, error: check.error ?? "Cannot register." };
  }

  const [formRow] = await dbAdmin
    .select()
    .from(forms)
    .where(and(eq(forms.ownerType, "EVENT"), eq(forms.ownerId, evRow.event.id)))
    .limit(1);

  const fields = formRow
    ? await dbAdmin
        .select()
        .from(formFields)
        .where(eq(formFields.formId, formRow.id))
    : [];

  const validation = validateFormAnswers(fields, input.answers);
  if (!validation.ok) {
    const firstErr = Object.values(validation.fieldErrors)[0];
    return {
      ok: false,
      error: firstErr ?? "Please fix required registration answers.",
    };
  }

  const regId = existingReg?.id ?? generateUuidV7();
  const checkinToken = computeEventCheckinCode(
    evRow.event.id,
    regId,
    evRow.event.checkinSecret,
  );

  if (existingReg) {
    await dbAdmin
      .update(eventRegistrations)
      .set({
        status: check.assignedStatus,
        answersJson: validation.sanitized,
        checkinToken,
        updatedAt: new Date(),
      })
      .where(eq(eventRegistrations.id, existingReg.id));
  } else {
    await dbAdmin.insert(eventRegistrations).values({
      id: regId,
      clubId: evRow.event.clubId,
      eventId: evRow.event.id,
      userId: ctx.effectiveUserId,
      status: check.assignedStatus,
      answersJson: validation.sanitized,
      checkinToken,
    });
  }

  await dbAdmin.insert(notifications).values({
    userId: ctx.effectiveUserId,
    clubId: evRow.event.clubId,
    type: "EVENT_REGISTERED",
    title: `${check.assignedStatus === "WAITLISTED" ? "Waitlisted" : "Registered"}: ${evRow.event.title}`,
    body: `Your event check-in pass code is ${checkinToken}.`,
    actionUrl: `/c/${evRow.clubSlug}/events/${evRow.event.slug}`,
  });

  revalidatePath(`/c/${evRow.clubSlug}/events/${evRow.event.slug}`);
  revalidatePath(`/club/${evRow.clubSlug}/events/${evRow.event.id}`);
  revalidatePath("/dashboard");

  return {
    ok: true,
    message:
      check.assignedStatus === "WAITLISTED"
        ? "Event is at capacity — you have been added to the waitlist."
        : "Registration confirmed! View your QR Check-In Pass below.",
  };
}

export async function checkInAttendeeAction(input: {
  clubId: string;
  clubSlug: string;
  eventId: string;
  payload: string;
}): Promise<EventActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "event.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const parsed = parseCheckinPayload(input.payload);
  if (!parsed) {
    return {
      ok: false,
      error:
        "Invalid QR payload or registration ID. Expected EVENT:<uuid>:<code12> or registration UUID.",
    };
  }

  const [row] = await dbAdmin
    .select({
      reg: eventRegistrations,
      event: events,
    })
    .from(eventRegistrations)
    .innerJoin(events, eq(eventRegistrations.eventId, events.id))
    .where(
      and(
        eq(eventRegistrations.id, parsed.registrationId),
        eq(eventRegistrations.eventId, input.eventId),
        eq(eventRegistrations.clubId, input.clubId),
      ),
    )
    .limit(1);

  if (!row) return { ok: false, error: "Registration not found for this event." };

  if (parsed.code) {
    const valid = verifyEventCheckinCode(
      row.event.id,
      row.reg.id,
      row.event.checkinSecret,
      parsed.code,
    );
    if (!valid) {
      return { ok: false, error: "Check-in HMAC signature verification failed." };
    }
  }

  if (row.reg.status === "ATTENDED") {
    return { ok: true, message: "Attendee is already checked in." };
  }

  const now = new Date();
  await dbAdmin.transaction(async (tx) => {
    await tx
      .update(eventRegistrations)
      .set({
        status: "ATTENDED",
        checkedInAt: now,
        checkedInBy: ctx!.effectiveUserId,
        updatedAt: now,
      })
      .where(eq(eventRegistrations.id, row.reg.id));

    const [member] = await tx
      .select({ id: clubMembers.id })
      .from(clubMembers)
      .where(
        and(
          eq(clubMembers.clubId, input.clubId),
          eq(clubMembers.userId, row.reg.userId),
          eq(clubMembers.status, "ACTIVE"),
        ),
      )
      .limit(1);

    if (member) {
      await tx.insert(memberContributions).values({
        clubId: input.clubId,
        userId: row.reg.userId,
        eventId: row.event.id,
        kind: "EVENT_ATTENDANCE",
        points: 5,
        note: `Attended event: ${row.event.title}`,
        recordedBy: ctx!.effectiveUserId,
      });
    }
  });

  revalidatePath(`/club/${input.clubSlug}/events/${input.eventId}`);
  revalidatePath(`/club/${input.clubSlug}/members`);
  revalidatePath("/dashboard");
  return { ok: true, message: "Attendee checked in!" };
}

export async function issueEventCertificatesAction(input: {
  clubId: string;
  clubSlug: string;
  eventId: string;
}): Promise<EventActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "event.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [ev] = await dbAdmin
    .select()
    .from(events)
    .where(and(eq(events.id, input.eventId), eq(events.clubId, input.clubId)))
    .limit(1);
  if (!ev) return { ok: false, error: "Event not found." };

  const attended = await dbAdmin
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventId, ev.id),
        eq(eventRegistrations.status, "ATTENDED"),
      ),
    );

  const unissued = attended.filter((r) => !r.certificateIssuedAt);
  if (unissued.length === 0) {
    return {
      ok: false,
      error: "No unissued ATTENDED registrations to issue certificates for.",
    };
  }

  const now = new Date();
  await dbAdmin.transaction(async (tx) => {
    await tx
      .update(eventRegistrations)
      .set({ certificateIssuedAt: now, updatedAt: now })
      .where(
        inArray(
          eventRegistrations.id,
          unissued.map((r) => r.id),
        ),
      );

    await tx.insert(notifications).values(
      unissued.map((r) => ({
        userId: r.userId,
        clubId: input.clubId,
        type: "EVENT_CERTIFICATE_ISSUED",
        title: `Certificate ready: ${ev.title}`,
        body: `Your verified participation certificate for ${ev.title} is ready to view/print.`,
        actionUrl: `/dashboard/certificates/${r.id}`,
      })),
    );
  });

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "event.certificates_issued",
    targetType: "event",
    targetId: ev.id,
    diffJson: { issuedCount: unissued.length },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${input.clubSlug}/events/${ev.id}`);
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Issued certificates to ${unissued.length} attendee(s).`,
  };
}

export async function recordMemberContributionAction(input: {
  clubId: string;
  clubSlug: string;
  userId: string;
  points: number;
  note: string;
}): Promise<EventActionResult> {
  const cleanNote = input.note.trim();
  if (cleanNote.length < 3 || cleanNote.length > 300) {
    return { ok: false, error: "Note must be 3–300 characters." };
  }
  if (!Number.isInteger(input.points) || input.points < 1 || input.points > 100) {
    return { ok: false, error: "Points must be an integer between 1 and 100." };
  }

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  const access = await getUserClubAccess(ctx.effectiveUserId, input.clubId);
  if (
    !access ||
    (!hasEffectivePermission(access, "event.manage") &&
      !hasEffectivePermission(access, "club.members.manage"))
  ) {
    return {
      ok: false,
      error: "Requires event.manage or club.members.manage permission.",
    };
  }

  await dbAdmin.insert(memberContributions).values({
    clubId: input.clubId,
    userId: input.userId,
    kind: "CONTRIBUTION_LOG",
    points: input.points,
    note: cleanNote,
    recordedBy: ctx.effectiveUserId,
  });

  revalidatePath(`/club/${input.clubSlug}/members`);
  return { ok: true, message: "Contribution points recorded." };
}
