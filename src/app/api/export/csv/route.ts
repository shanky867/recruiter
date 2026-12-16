import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  applications,
  clubDomains,
  clubs,
  drivePositions,
  driveRounds,
  evaluations,
  formFields,
  forms,
  profiles,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  hasEffectivePermission,
  hasPermissionAnywhere,
} from "@/lib/rbac/constants";
import {
  getUserClubAccess,
  isActiveDriveApplicant,
} from "@/lib/rbac/server";
import { buildCsvString } from "@/lib/recruitment/csv";
import { computeRoundAverages } from "@/lib/recruitment/leaderboard";
import { appendAuditLog } from "@/lib/security/audit";

const querySchema = z.object({
  clubId: z.string().uuid(),
  driveId: z.string().uuid(),
  positionId: z.string().optional(),
  status: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const parsed = querySchema.safeParse({
    clubId: req.nextUrl.searchParams.get("clubId"),
    driveId: req.nextUrl.searchParams.get("driveId"),
    positionId: req.nextUrl.searchParams.get("positionId") ?? undefined,
    status: req.nextUrl.searchParams.get("status") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Missing or invalid clubId / driveId" },
      { status: 400 },
    );
  }
  const { clubId, driveId, positionId, status } = parsed.data;

  if (await isActiveDriveApplicant(ctx.effectiveUserId, driveId)) {
    return NextResponse.json(
      { error: "Blocked by active-applicant Conflict of Interest isolation" },
      { status: 403 },
    );
  }

  const access = await getUserClubAccess(ctx.effectiveUserId, clubId);
  if (!access || !hasPermissionAnywhere(access, "applicant.export")) {
    return NextResponse.json(
      { error: "Forbidden: missing applicant.export permission" },
      { status: 403 },
    );
  }

  const [clubRows, driveRows, positions, domains, rounds, driveForms] =
    await Promise.all([
      dbAdmin.select().from(clubs).where(eq(clubs.id, clubId)).limit(1),
      dbAdmin
        .select()
        .from(recruitmentDrives)
        .where(
          and(
            eq(recruitmentDrives.id, driveId),
            eq(recruitmentDrives.clubId, clubId),
          ),
        )
        .limit(1),
      dbAdmin
        .select()
        .from(drivePositions)
        .where(
          and(
            eq(drivePositions.driveId, driveId),
            eq(drivePositions.clubId, clubId),
          ),
        ),
      dbAdmin
        .select({ id: clubDomains.id, name: clubDomains.name })
        .from(clubDomains)
        .where(eq(clubDomains.clubId, clubId)),
      dbAdmin
        .select()
        .from(driveRounds)
        .where(eq(driveRounds.driveId, driveId)),
      dbAdmin
        .select({ id: forms.id })
        .from(forms)
        .where(
          and(
            eq(forms.ownerType, "RECRUITMENT_DRIVE"),
            eq(forms.ownerId, driveId),
          ),
        )
        .limit(1),
    ]);

  const club = clubRows[0];
  const drive = driveRows[0];
  if (!club || !drive) {
    return NextResponse.json({ error: "Drive not found" }, { status: 404 });
  }

  const permittedPositions = positions.filter((p) =>
    hasEffectivePermission(access, "applicant.export", p.domainId),
  );
  if (permittedPositions.length === 0) {
    return NextResponse.json(
      { error: "Forbidden for all positions in this drive" },
      { status: 403 },
    );
  }

  const permittedPosIds = permittedPositions.map((p) => p.id);
  const posMap = new Map(permittedPositions.map((p) => [p.id, p]));
  const domainMap = new Map(domains.map((d) => [d.id, d.name]));
  const roundMap = new Map(rounds.map((r) => [r.id, r]));

  const [fields, appRows] = await Promise.all([
    driveForms[0]
      ? dbAdmin
          .select()
          .from(formFields)
          .where(eq(formFields.formId, driveForms[0].id))
          .orderBy(asc(formFields.sortOrder))
      : Promise.resolve([]),
    dbAdmin
      .select({
        application: applications,
        applicant: profiles,
      })
      .from(applications)
      .innerJoin(profiles, eq(applications.applicantUserId, profiles.id))
      .where(
        and(
          eq(applications.clubId, clubId),
          eq(applications.driveId, driveId),
          inArray(applications.positionId, permittedPosIds),
          ne(applications.status, "DRAFT"),
        ),
      ),
  ]);

  const filteredApps = appRows.filter((r) => {
    if (positionId && positionId !== "ALL" && r.application.positionId !== positionId) {
      return false;
    }
    if (status && status !== "ALL" && r.application.status !== status) {
      return false;
    }
    return true;
  });

  const appIds = filteredApps.map((a) => a.application.id);
  const evalRows =
    appIds.length > 0
      ? await dbAdmin
          .select({
            applicationId: evaluations.applicationId,
            roundId: evaluations.roundId,
            overallScore: evaluations.overallScore,
            submittedAt: evaluations.submittedAt,
          })
          .from(evaluations)
          .where(inArray(evaluations.applicationId, appIds))
      : [];

  const evalsByApp = new Map<
    string,
    Array<{ roundNumber: number; overallScore: number; submittedAt: Date | null }>
  >();
  for (const ev of evalRows) {
    const r = roundMap.get(ev.roundId);
    if (!r) continue;
    const list = evalsByApp.get(ev.applicationId) ?? [];
    list.push({
      roundNumber: r.roundNumber,
      overallScore: ev.overallScore,
      submittedAt: ev.submittedAt,
    });
    evalsByApp.set(ev.applicationId, list);
  }

  const headersList = [
    "Application ID",
    "Status",
    "Applied Role",
    "Domain",
    "Current Stage",
    "Full Name",
    "SRN",
    "Email",
    "Phone",
    "Campus",
    "Branch",
    "Semester",
    "Overall Avg Score",
    "Manual Tie-Break Rank",
    "Submitted At (UTC)",
    ...fields.map((f) => f.label),
  ];

  const csvRows = filteredApps.map((row) => {
    const pos = posMap.get(row.application.positionId);
    const domainName = pos ? (domainMap.get(pos.domainId) ?? "") : "";
    const curRound = row.application.currentRoundId
      ? roundMap.get(row.application.currentRoundId)
      : null;

    const canRevealIdentity =
      !drive.anonymousR1 ||
      (curRound?.roundNumber ?? 1) > 1 ||
      (pos
        ? hasEffectivePermission(access, "decision.finalize", pos.domainId)
        : false);

    const avgs = computeRoundAverages(evalsByApp.get(row.application.id) ?? []);
    const answers = row.application.answersJson ?? {};

    return [
      row.application.id,
      row.application.status,
      pos?.title ?? "",
      domainName,
      curRound ? `R${curRound.roundNumber}: ${curRound.name}` : "",
      canRevealIdentity
        ? row.applicant.fullName
        : `Candidate #${row.application.id.slice(-6).toUpperCase()}`,
      canRevealIdentity ? (row.applicant.srn ?? "") : "",
      canRevealIdentity ? row.applicant.email : "",
      canRevealIdentity ? (row.applicant.phone ?? "") : "",
      row.applicant.campus,
      row.applicant.branch,
      row.applicant.semester,
      avgs.overallAvg ?? "",
      row.application.manualTiebreakRank ?? "",
      row.application.submittedAt
        ? row.application.submittedAt.toISOString()
        : "",
      ...fields.map((f) => answers[f.id] ?? ""),
    ];
  });

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    null;

  await appendAuditLog({
    clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "applicant.export_csv",
    targetType: "recruitment_drive",
    targetId: driveId,
    diffJson: {
      exportedCount: csvRows.length,
      positionId: positionId ?? "ALL",
      status: status ?? "ALL",
    },
    ip,
  });

  const csvBody = buildCsvString(headersList, csvRows);
  const safeFilename = `${club.slug}-${drive.slug}-applicants.csv`.replace(
    /[^a-zA-Z0-9._-]/g,
    "-",
  );

  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "no-store",
    },
  });
}
