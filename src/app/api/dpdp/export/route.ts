import { desc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { dbAdmin } from "@/db";
import {
  applications,
  clubMembers,
  clubs,
  drivePositions,
  interviewSlots,
  notifications,
  profiles,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { assertNotImpersonating } from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  try {
    assertNotImpersonating(ctx, "DPDP self-service export");
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 403 },
    );
  }

  const userId = ctx.effectiveUserId;

  const [profileRows, memberships, myApps, mySlots, myNotifications] =
    await Promise.all([
      dbAdmin.select().from(profiles).where(eq(profiles.id, userId)).limit(1),
      dbAdmin
        .select({
          memberId: clubMembers.id,
          clubName: clubs.name,
          clubSlug: clubs.slug,
          status: clubMembers.status,
          joinedAt: clubMembers.joinedAt,
        })
        .from(clubMembers)
        .innerJoin(clubs, eq(clubMembers.clubId, clubs.id))
        .where(eq(clubMembers.userId, userId)),
      dbAdmin
        .select({
          applicationId: applications.id,
          clubName: clubs.name,
          driveTitle: recruitmentDrives.title,
          positionTitle: drivePositions.title,
          status: applications.status,
          answersJson: applications.answersJson,
          dpdpConsentAt: applications.dpdpConsentAt,
          submittedAt: applications.submittedAt,
          updatedAt: applications.updatedAt,
        })
        .from(applications)
        .innerJoin(clubs, eq(applications.clubId, clubs.id))
        .innerJoin(
          recruitmentDrives,
          eq(applications.driveId, recruitmentDrives.id),
        )
        .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
        .where(eq(applications.applicantUserId, userId))
        .orderBy(desc(applications.updatedAt)),
      dbAdmin
        .select({
          slotId: interviewSlots.id,
          mode: interviewSlots.mode,
          startsAt: interviewSlots.startsAt,
          endsAt: interviewSlots.endsAt,
          venueRoom: interviewSlots.venueRoom,
          meetingUrl: interviewSlots.meetingUrl,
          status: interviewSlots.status,
          rescheduleReason: interviewSlots.rescheduleReason,
        })
        .from(interviewSlots)
        .where(eq(interviewSlots.applicantUserId, userId))
        .orderBy(desc(interviewSlots.startsAt)),
      dbAdmin
        .select({
          id: notifications.id,
          type: notifications.type,
          title: notifications.title,
          body: notifications.body,
          readAt: notifications.readAt,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(100),
    ]);

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    null;

  await appendAuditLog({
    clubId: null,
    actorUserId: ctx.realActorId,
    impersonatedUserId: null,
    action: "dpdp.self_export",
    targetType: "profile",
    targetId: userId,
    diffJson: {
      applicationsCount: myApps.length,
      membershipsCount: memberships.length,
    },
    ip,
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    notice:
      "India DPDP Act 2023 self-service personal data export. Confidential panelist scorecards and internal question banks are excluded.",
    profile: profileRows[0] ?? null,
    clubMemberships: memberships,
    applications: myApps,
    interviewSlots: mySlots,
    notifications: myNotifications,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="pesu-clubs-dpdp-export.json"',
      "Cache-Control": "no-store",
    },
  });
}
