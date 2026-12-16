"use server";

import { and, eq, inArray, ne, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { dbAdmin } from "@/db";
import {
  applications,
  clubMembers,
  clubRoles,
  clubs,
  interviewSlots,
  memberRoleAssignments,
  notifications,
  profiles,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from "@/lib/auth/supabase-server";
import {
  buildAnonymizedProfilePatch,
  isDrivePurgeEligible,
  isRejectedPurgeableStatus,
  scrubApplicationAnswers,
} from "@/lib/privacy/dpdp";
import {
  assertClubPermission,
  assertNotImpersonating,
} from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";

export interface PrivacyActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  scrubbedCount?: number;
}

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

export async function deleteMyAccountAction(input: {
  confirmation: string;
}): Promise<PrivacyActionResult> {
  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Self-service account deletion");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const trimmedConfirm = input.confirmation.trim().toUpperCase();
  const matchesDelete = trimmedConfirm === "DELETE";
  const matchesSrn =
    ctx.profile.srn !== null &&
    trimmedConfirm === ctx.profile.srn.trim().toUpperCase();

  if (!matchesDelete && !matchesSrn) {
    return {
      ok: false,
      error: "Type DELETE (or your exact SRN) to confirm account anonymization.",
    };
  }

  const userId = ctx.effectiveUserId;

  // Prevent sole active Co-Head from deleting their account and breaking club governance
  const activeMemberships = await dbAdmin
    .select({
      memberId: clubMembers.id,
      clubId: clubMembers.clubId,
      clubName: clubs.name,
      clubStatus: clubs.status,
    })
    .from(clubMembers)
    .innerJoin(clubs, eq(clubMembers.clubId, clubs.id))
    .where(
      and(eq(clubMembers.userId, userId), eq(clubMembers.status, "ACTIVE")),
    );

  for (const m of activeMemberships) {
    if (m.clubStatus !== "ACTIVE") continue;
    const coHeads = await dbAdmin
      .select({ userId: clubMembers.userId })
      .from(clubMembers)
      .innerJoin(
        memberRoleAssignments,
        eq(memberRoleAssignments.clubMemberId, clubMembers.id),
      )
      .innerJoin(clubRoles, eq(memberRoleAssignments.clubRoleId, clubRoles.id))
      .where(
        and(
          eq(clubMembers.clubId, m.clubId),
          eq(clubMembers.status, "ACTIVE"),
          eq(clubRoles.rank, 100),
        ),
      );
    const uniqueCoHeadIds = new Set(coHeads.map((c) => c.userId));
    if (uniqueCoHeadIds.has(userId) && uniqueCoHeadIds.size <= 1) {
      return {
        ok: false,
        error: `You are the sole active Co-Head of ${m.clubName}. Assign another Co-Head in Members & Roles before deleting your account.`,
      };
    }
  }

  const now = new Date();
  const patch = buildAnonymizedProfilePatch(userId, now);

  await dbAdmin.transaction(async (tx) => {
    await tx.update(profiles).set(patch).where(eq(profiles.id, userId));

    const userApps = await tx
      .select({
        id: applications.id,
        answersJson: applications.answersJson,
      })
      .from(applications)
      .where(eq(applications.applicantUserId, userId));

    for (const app of userApps) {
      await tx
        .update(applications)
        .set({
          answersJson: scrubApplicationAnswers(app.answersJson ?? {}),
          updatedAt: now,
        })
        .where(eq(applications.id, app.id));
    }

    await tx
      .update(interviewSlots)
      .set({
        status: "CANCELLED",
        rescheduleReason: null,
        updatedAt: now,
      })
      .where(
        and(
          or(
            eq(interviewSlots.applicantUserId, userId),
            eq(interviewSlots.interviewerUserId, userId),
          ),
          inArray(interviewSlots.status, ["SCHEDULED", "RESCHEDULE_REQUESTED"]),
        ),
      );

    const memberIds = await tx
      .select({ id: clubMembers.id })
      .from(clubMembers)
      .where(eq(clubMembers.userId, userId));

    if (memberIds.length > 0) {
      await tx.delete(memberRoleAssignments).where(
        inArray(
          memberRoleAssignments.clubMemberId,
          memberIds.map((m) => m.id),
        ),
      );
      await tx
        .update(clubMembers)
        .set({ status: "REMOVED", updatedAt: now })
        .where(eq(clubMembers.userId, userId));
    }

    await tx.delete(notifications).where(eq(notifications.userId, userId));
  });

  await appendAuditLog({
    clubId: null,
    actorUserId: ctx.realActorId,
    impersonatedUserId: null,
    action: "dpdp.account_anonymize",
    targetType: "profile",
    targetId: userId,
    diffJson: {
      anonymizedAt: now.toISOString(),
      clearedSrnAndContact: true,
    },
    ip: await clientIp(),
  });

  // Sign out active session
  try {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  } catch {
    // Non-fatal if session cookie already cleared
  }

  // Best-effort auth user deletion when SUPABASE_SERVICE_ROLE_KEY is present
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const adminClient = createAdminSupabaseClient();
      await adminClient.auth.admin.deleteUser(userId);
    } catch {
      // Anonymized profile + isBanned=true already prevents login even if auth cleanup fails
    }
  }

  revalidatePath("/dashboard");
  revalidatePath("/clubs");
  revalidatePath("/admin");

  return {
    ok: true,
    message:
      "Your personal data has been anonymized and your session signed out.",
  };
}

export async function purgeExpiredArchivedDrivePiiAction(input: {
  driveId: string;
}): Promise<PrivacyActionResult> {
  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Purging archived drive PII");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [row] = await dbAdmin
    .select({
      drive: recruitmentDrives,
      clubSlug: clubs.slug,
      clubName: clubs.name,
    })
    .from(recruitmentDrives)
    .innerJoin(clubs, eq(recruitmentDrives.clubId, clubs.id))
    .where(eq(recruitmentDrives.id, input.driveId))
    .limit(1);

  if (!row) {
    return { ok: false, error: "Recruitment drive not found." };
  }

  if (!ctx.isSuperAdminEffective) {
    try {
      await assertClubPermission(ctx, row.drive.clubId, "decision.finalize", {
        driveId: row.drive.id,
      });
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  const now = new Date();
  if (!isDrivePurgeEligible(row.drive, now)) {
    return {
      ok: false,
      error:
        "Drive must be ARCHIVED and past its 6-month dpdpPurgeDueAt timestamp before purging PII.",
    };
  }

  const scrubbedCount = await dbAdmin.transaction(async (tx) => {
    const appRows = await tx
      .select({
        id: applications.id,
        status: applications.status,
        answersJson: applications.answersJson,
      })
      .from(applications)
      .where(
        and(
          eq(applications.driveId, row.drive.id),
          ne(applications.status, "ACCEPTED"),
        ),
      );

    const targets = appRows.filter((a) => isRejectedPurgeableStatus(a.status));
    for (const app of targets) {
      await tx
        .update(applications)
        .set({
          answersJson: scrubApplicationAnswers(app.answersJson ?? {}),
          updatedAt: now,
        })
        .where(eq(applications.id, app.id));
    }

    if (targets.length > 0) {
      await tx
        .update(interviewSlots)
        .set({ rescheduleReason: null, updatedAt: now })
        .where(
          inArray(
            interviewSlots.applicationId,
            targets.map((t) => t.id),
          ),
        );
    }

    return targets.length;
  });

  await appendAuditLog({
    clubId: row.drive.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: null,
    action: "dpdp.purge_archived_drive",
    targetType: "recruitment_drive",
    targetId: row.drive.id,
    diffJson: {
      driveTitle: row.drive.title,
      scrubbedCount,
      purgedAt: now.toISOString(),
    },
    ip: await clientIp(),
  });

  revalidatePath("/admin");
  revalidatePath(`/club/${row.clubSlug}/drives`);

  return {
    ok: true,
    scrubbedCount,
    message: `Scrubbed application PII for ${scrubbedCount} non-accepted application(s) in "${row.drive.title}".`,
  };
}
