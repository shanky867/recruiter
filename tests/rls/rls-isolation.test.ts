import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAdmin, getPoolClient, withUserContext } from "@/db";
import {
  applications,
  auditLogs,
  clubDomains,
  clubMembers,
  clubRolePermissions,
  clubRoles,
  clubs,
  drivePositions,
  driveRounds,
  evaluations,
  memberRoleAssignments,
  profiles,
  questionBankItems,
  recruitmentDrives,
  roundEvaluators,
} from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import { assertNotImpersonating } from "@/lib/rbac/server";

const HAS_DB = Boolean(
  process.env.DATABASE_POOL_URL || process.env.DATABASE_DIRECT_URL,
);

if (process.env.REQUIRE_RLS_DB === "1" && !HAS_DB) {
  throw new Error(
    "REQUIRE_RLS_DB=1 is set, but DATABASE_POOL_URL / DATABASE_DIRECT_URL is missing.",
  );
}

describe.skipIf(!HAS_DB)("Postgres RLS & Governance Security Isolation", () => {
  const tag = randomUUID().slice(0, 8);
  const now = new Date();

  const headAId = randomUUID();
  const leadAId = randomUUID();
  const interviewerAId = randomUUID();
  const panelist2AId = randomUUID();
  const headBId = randomUUID();
  const studentId = randomUUID();
  const userIds = [
    headAId,
    leadAId,
    interviewerAId,
    panelist2AId,
    headBId,
    studentId,
  ];

  let clubAId = "";
  let clubBId = "";
  let domainAId = "";
  let driveAId = "";
  let driveBId = "";
  let positionAId = "";
  let round2AId = "";
  let studentAppAId = "";
  let headAMemberAssignmentId = "";

  beforeAll(async () => {
    await dbAdmin.insert(profiles).values([
      {
        id: headAId,
        srn: `PES1UG99RL${tag.slice(0, 2).toUpperCase()}1`,
        fullName: "Club A Head",
        email: `heada+${tag}@example.com`,
        campus: "RR",
        branch: "CSE",
        semester: 6,
        dpdpConsentAt: now,
      },
      {
        id: leadAId,
        srn: `PES1UG99RL${tag.slice(0, 2).toUpperCase()}2`,
        fullName: "Club A Lead",
        email: `leada+${tag}@example.com`,
        campus: "RR",
        branch: "CSE",
        semester: 6,
        dpdpConsentAt: now,
      },
      {
        id: interviewerAId,
        srn: `PES1UG99RL${tag.slice(0, 2).toUpperCase()}3`,
        fullName: "Club A Interviewer 1",
        email: `int1a+${tag}@example.com`,
        campus: "RR",
        branch: "ECE",
        semester: 5,
        dpdpConsentAt: now,
      },
      {
        id: panelist2AId,
        srn: `PES1UG99RL${tag.slice(0, 2).toUpperCase()}4`,
        fullName: "Club A Panelist 2",
        email: `int2a+${tag}@example.com`,
        campus: "EC",
        branch: "CSE",
        semester: 5,
        dpdpConsentAt: now,
      },
      {
        id: headBId,
        srn: `PES2UG99RL${tag.slice(0, 2).toUpperCase()}5`,
        fullName: "Club B Head",
        email: `headb+${tag}@example.com`,
        campus: "EC",
        branch: "CSE",
        semester: 7,
        dpdpConsentAt: now,
      },
      {
        id: studentId,
        srn: `PES1UG99RL${tag.slice(0, 2).toUpperCase()}6`,
        fullName: "Test Student",
        email: `student+${tag}@example.com`,
        campus: "RR",
        branch: "CSE",
        semester: 3,
        dpdpConsentAt: now,
      },
    ]);

    const [clubA] = await dbAdmin
      .insert(clubs)
      .values({
        slug: `rls-club-a-${tag}`,
        name: `RLS Club A ${tag}`,
        category: "Technical",
        campus: "RR",
        createdBy: headAId,
      })
      .returning({ id: clubs.id });
    clubAId = clubA.id;

    const [clubB] = await dbAdmin
      .insert(clubs)
      .values({
        slug: `rls-club-b-${tag}`,
        name: `RLS Club B ${tag}`,
        category: "Cultural",
        campus: "EC",
        createdBy: headBId,
      })
      .returning({ id: clubs.id });
    clubBId = clubB.id;

    const [domA] = await dbAdmin
      .insert(clubDomains)
      .values({ clubId: clubAId, name: "Engineering", slug: "eng" })
      .returning({ id: clubDomains.id });
    domainAId = domA.id;

    const [domB] = await dbAdmin
      .insert(clubDomains)
      .values({ clubId: clubBId, name: "Design", slug: "design" })
      .returning({ id: clubDomains.id });

    const [roleHeadA, roleLeadA, roleIntA, roleHeadB] = await dbAdmin
      .insert(clubRoles)
      .values([
        { clubId: clubAId, name: "Head", slug: "head", rank: 100 },
        { clubId: clubAId, name: "Domain Lead", slug: "lead", rank: 60 },
        { clubId: clubAId, name: "Interviewer", slug: "interviewer", rank: 40 },
        { clubId: clubBId, name: "Head", slug: "head", rank: 100 },
      ])
      .returning({ id: clubRoles.id });

    await dbAdmin.insert(clubRolePermissions).values([
      { roleId: roleHeadA.id, permissionKey: "drive.manage" },
      { roleId: roleHeadA.id, permissionKey: "question_bank.manage" },
      { roleId: roleHeadA.id, permissionKey: "applicant.view" },
      { roleId: roleHeadA.id, permissionKey: "interview.evaluate" },
      { roleId: roleHeadA.id, permissionKey: "decision.finalize" },
      { roleId: roleHeadA.id, permissionKey: "audit.view" },
      { roleId: roleLeadA.id, permissionKey: "question_bank.manage" },
      { roleId: roleLeadA.id, permissionKey: "applicant.view" },
      { roleId: roleLeadA.id, permissionKey: "interview.evaluate" },
      { roleId: roleIntA.id, permissionKey: "interview.evaluate" },
      { roleId: roleHeadB.id, permissionKey: "drive.manage" },
      { roleId: roleHeadB.id, permissionKey: "question_bank.manage" },
      { roleId: roleHeadB.id, permissionKey: "applicant.view" },
      { roleId: roleHeadB.id, permissionKey: "audit.view" },
    ]);

    const [memHeadA, memLeadA, memIntA, memPan2A, memHeadB] = await dbAdmin
      .insert(clubMembers)
      .values([
        { clubId: clubAId, userId: headAId, status: "ACTIVE" },
        {
          clubId: clubAId,
          userId: leadAId,
          primaryDomainId: domainAId,
          status: "ACTIVE",
        },
        {
          clubId: clubAId,
          userId: interviewerAId,
          primaryDomainId: domainAId,
          status: "ACTIVE",
        },
        {
          clubId: clubAId,
          userId: panelist2AId,
          primaryDomainId: domainAId,
          status: "ACTIVE",
        },
        { clubId: clubBId, userId: headBId, status: "ACTIVE" },
      ])
      .returning({ id: clubMembers.id });

    const [assignHeadA] = await dbAdmin
      .insert(memberRoleAssignments)
      .values([
        { clubMemberId: memHeadA.id, clubRoleId: roleHeadA.id },
        {
          clubMemberId: memLeadA.id,
          clubRoleId: roleLeadA.id,
          scopeDomainId: domainAId,
        },
        {
          clubMemberId: memIntA.id,
          clubRoleId: roleIntA.id,
          scopeDomainId: domainAId,
        },
        {
          clubMemberId: memPan2A.id,
          clubRoleId: roleIntA.id,
          scopeDomainId: domainAId,
        },
        { clubMemberId: memHeadB.id, clubRoleId: roleHeadB.id },
      ])
      .returning({ id: memberRoleAssignments.id });
    headAMemberAssignmentId = assignHeadA.id;

    const [drvA] = await dbAdmin
      .insert(recruitmentDrives)
      .values({
        clubId: clubAId,
        title: `Drive A ${tag}`,
        slug: `drive-a-${tag}`,
        status: "OPEN",
      })
      .returning({ id: recruitmentDrives.id });
    driveAId = drvA.id;

    const [drvB] = await dbAdmin
      .insert(recruitmentDrives)
      .values({
        clubId: clubBId,
        title: `Drive B ${tag}`,
        slug: `drive-b-${tag}`,
        status: "OPEN",
      })
      .returning({ id: recruitmentDrives.id });
    driveBId = drvB.id;

    const [posA] = await dbAdmin
      .insert(drivePositions)
      .values({
        driveId: driveAId,
        clubId: clubAId,
        domainId: domainAId,
        title: "Core Dev",
        seats: 2,
        targetRoleId: roleIntA.id,
        openToAll: true,
      })
      .returning({ id: drivePositions.id });
    positionAId = posA.id;

    const [posB] = await dbAdmin
      .insert(drivePositions)
      .values({
        driveId: driveBId,
        clubId: clubBId,
        domainId: domB.id,
        title: "UI Designer",
        seats: 1,
        targetRoleId: roleHeadB.id,
        openToAll: true,
      })
      .returning({ id: drivePositions.id });

    const [r2A] = await dbAdmin
      .insert(driveRounds)
      .values({
        driveId: driveAId,
        positionId: positionAId,
        clubId: clubAId,
        roundNumber: 2,
        name: "Technical Interview",
        mode: "ONLINE",
      })
      .returning({ id: driveRounds.id });
    round2AId = r2A.id;

    await dbAdmin.insert(roundEvaluators).values([
      { roundId: round2AId, userId: interviewerAId, clubId: clubAId },
      { roundId: round2AId, userId: panelist2AId, clubId: clubAId },
      { roundId: round2AId, userId: headAId, clubId: clubAId },
    ]);

    await dbAdmin.insert(questionBankItems).values([
      {
        clubId: clubAId,
        domainId: domainAId,
        prompt: "Secret Club A Question",
        referenceAnswer: "Answer A",
        difficulty: "MEDIUM",
        tags: ["dsa"],
        isActive: true,
      },
      {
        clubId: clubBId,
        domainId: domB.id,
        prompt: "Secret Club B Question",
        referenceAnswer: "Answer B",
        difficulty: "EASY",
        tags: ["ui"],
        isActive: true,
      },
    ]);

    const [appA] = await dbAdmin
      .insert(applications)
      .values({
        driveId: driveAId,
        positionId: positionAId,
        clubId: clubAId,
        applicantUserId: studentId,
        status: "SHORTLISTED",
        currentRoundId: round2AId,
        dpdpConsentAt: now,
        submittedAt: now,
      })
      .returning({ id: applications.id });
    studentAppAId = appA.id;

    await dbAdmin.insert(applications).values({
      driveId: driveBId,
      positionId: posB.id,
      clubId: clubBId,
      applicantUserId: studentId,
      status: "SUBMITTED",
      dpdpConsentAt: now,
      submittedAt: now,
    });

    await dbAdmin.insert(auditLogs).values({
      clubId: clubBId,
      actorUserId: headBId,
      action: "club.b.secret_action",
      targetType: "club",
      targetId: clubBId,
    });
  });

  afterAll(async () => {
    try {
      await dbAdmin.transaction(async (tx) => {
        await tx.execute(sql`set local app.bypass_cohead_guard = 'on'`);
        await tx
          .delete(auditLogs)
          .where(inArray(auditLogs.actorUserId, userIds));
        if (clubAId || clubBId) {
          const cids = [clubAId, clubBId].filter(Boolean);
          await tx
            .delete(auditLogs)
            .where(inArray(auditLogs.clubId, cids));
          await tx
            .delete(evaluations)
            .where(inArray(evaluations.clubId, cids));
          await tx
            .delete(applications)
            .where(inArray(applications.clubId, cids));
          await tx.delete(clubs).where(inArray(clubs.id, cids));
        }
        await tx.delete(profiles).where(inArray(profiles.id, userIds));
      });
    } finally {
      await getPoolClient().end();
    }
  });

  it("1. enforces strict cross-club isolation across drives, members, questions, applicants, and audit logs", async () => {
    await withUserContext(headAId, async (tx) => {
      const clubBApps = await tx
        .select()
        .from(applications)
        .where(eq(applications.clubId, clubBId));
      expect(clubBApps).toHaveLength(0);

      const clubBQuestions = await tx
        .select()
        .from(questionBankItems)
        .where(eq(questionBankItems.clubId, clubBId));
      expect(clubBQuestions).toHaveLength(0);

      const clubBAudits = await tx
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.clubId, clubBId));
      expect(clubBAudits).toHaveLength(0);

      const updatedClubB = await tx
        .update(clubs)
        .set({ name: "Hijacked" })
        .where(eq(clubs.id, clubBId))
        .returning({ id: clubs.id });
      expect(updatedClubB).toHaveLength(0);
    });
  });

  it("2. denies Interviewer direct SELECT on question_bank_items while allowing Domain Lead", async () => {
    const intRows = await withUserContext(interviewerAId, async (tx) =>
      tx
        .select()
        .from(questionBankItems)
        .where(eq(questionBankItems.clubId, clubAId)),
    );
    expect(intRows).toHaveLength(0);

    const leadRows = await withUserContext(leadAId, async (tx) =>
      tx
        .select()
        .from(questionBankItems)
        .where(eq(questionBankItems.clubId, clubAId)),
    );
    expect(leadRows.length).toBeGreaterThanOrEqual(1);
  });

  it("3. isolates active drive applicants from question_bank_items, peer applications, and evaluations", async () => {
    const [headApp] = await dbAdmin
      .insert(applications)
      .values({
        driveId: driveAId,
        positionId: positionAId,
        clubId: clubAId,
        applicantUserId: headAId,
        status: "SUBMITTED",
        dpdpConsentAt: now,
        submittedAt: now,
      })
      .returning({ id: applications.id });

    try {
      await withUserContext(headAId, async (tx) => {
        const bankRows = await tx
          .select()
          .from(questionBankItems)
          .where(eq(questionBankItems.clubId, clubAId));
        expect(bankRows).toHaveLength(0);

        const peerApps = await tx
          .select()
          .from(applications)
          .where(eq(applications.driveId, driveAId));
        expect(peerApps.every((a) => a.applicantUserId === headAId)).toBe(true);

        const evals = await tx
          .select()
          .from(evaluations)
          .where(eq(evaluations.clubId, clubAId));
        expect(evals).toHaveLength(0);
      });
    } finally {
      await dbAdmin.delete(applications).where(eq(applications.id, headApp.id));
    }
  });

  it("4. hides sibling panelist scorecards until viewer submits their own scorecard", async () => {
    await dbAdmin.insert(evaluations).values({
      clubId: clubAId,
      applicationId: studentAppAId,
      roundId: round2AId,
      evaluatorUserId: interviewerAId,
      overallScore: 8,
      verdict: "PASS",
      privateComments: "Strong systems knowledge",
      submittedAt: now,
    });

    const beforeSubmit = await withUserContext(panelist2AId, async (tx) =>
      tx
        .select()
        .from(evaluations)
        .where(
          and(
            eq(evaluations.applicationId, studentAppAId),
            eq(evaluations.roundId, round2AId),
          ),
        ),
    );
    expect(beforeSubmit).toHaveLength(0);

    await dbAdmin.insert(evaluations).values({
      clubId: clubAId,
      applicationId: studentAppAId,
      roundId: round2AId,
      evaluatorUserId: panelist2AId,
      overallScore: 7,
      verdict: "PASS",
      privateComments: "Good clarity",
      submittedAt: now,
    });

    const afterSubmit = await withUserContext(panelist2AId, async (tx) =>
      tx
        .select()
        .from(evaluations)
        .where(
          and(
            eq(evaluations.applicationId, studentAppAId),
            eq(evaluations.roundId, round2AId),
          ),
        ),
    );
    expect(afterSubmit).toHaveLength(2);
  });

  it("5. triggers enforce_last_cohead guard when attempting to strip sole Co-Head role", async () => {
    await expect(
      dbAdmin
        .delete(memberRoleAssignments)
        .where(eq(memberRoleAssignments.id, headAMemberAssignmentId)),
    ).rejects.toThrow();
  });

  it("6. blocks sensitive account/DPDP actions during Super-Admin impersonation", () => {
    const impersonatedCtx: AuthContext = {
      realActorId: headBId,
      effectiveUserId: studentId,
      isImpersonating: true,
      impersonationMinutesLeft: 25,
      isSuperAdminEffective: false,
      profile: {
        id: studentId,
        srn: "PES1UG99CS001",
        fullName: "Test Student",
        email: "student@example.com",
        phone: null,
        campus: "RR",
        branch: "CSE",
        semester: 3,
        avatarUrl: null,
        isSuperAdmin: false,
        isBanned: false,
        dpdpConsentAt: now,
        anonymizedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    };

    expect(() =>
      assertNotImpersonating(impersonatedCtx, "Self-service account deletion"),
    ).toThrow(/impersonating/i);
  });
});
