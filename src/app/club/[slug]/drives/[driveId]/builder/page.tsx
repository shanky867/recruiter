import { and, asc, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { DriveBuilder } from "@/components/drives/drive-builder";
import { dbAdmin } from "@/db";
import {
  clubDomains,
  clubMembers,
  clubRoles,
  drivePositions,
  driveRounds,
  formFields,
  forms,
  profiles,
  questionBankItems,
  quizAttempts,
  quizQuestions,
  recruitmentDrives,
  roundEvaluators,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  AuthorizationError,
  assertClubPermission,
  getClubBySlug,
} from "@/lib/rbac/server";

function toLocalDatetimeInput(d: Date | null): string {
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default async function DriveBuilderPage({
  params,
}: {
  params: Promise<{ slug: string; driveId: string }>;
}) {
  const { slug, driveId } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  try {
    await assertClubPermission(ctx, club.id, "drive.manage", { driveId });
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <strong>403 — Access Restricted:</strong> {e.message}
        </div>
      );
    }
    throw e;
  }

  const [drive] = await dbAdmin
    .select()
    .from(recruitmentDrives)
    .where(
      and(
        eq(recruitmentDrives.id, driveId),
        eq(recruitmentDrives.clubId, club.id),
      ),
    )
    .limit(1);

  if (!drive) notFound();

  const [
    domains,
    roles,
    posRows,
    roundRows,
    evalRows,
    memberRows,
    bankRows,
    formRows,
  ] = await Promise.all([
    dbAdmin
      .select({ id: clubDomains.id, name: clubDomains.name })
      .from(clubDomains)
      .where(eq(clubDomains.clubId, club.id))
      .orderBy(asc(clubDomains.sortOrder)),
    dbAdmin
      .select({ id: clubRoles.id, name: clubRoles.name, slug: clubRoles.slug })
      .from(clubRoles)
      .where(eq(clubRoles.clubId, club.id))
      .orderBy(asc(clubRoles.rank)),
    dbAdmin
      .select()
      .from(drivePositions)
      .where(eq(drivePositions.driveId, drive.id))
      .orderBy(asc(drivePositions.sortOrder)),
    dbAdmin
      .select()
      .from(driveRounds)
      .where(eq(driveRounds.driveId, drive.id))
      .orderBy(asc(driveRounds.roundNumber)),
    dbAdmin
      .select()
      .from(roundEvaluators)
      .where(eq(roundEvaluators.clubId, club.id)),
    dbAdmin
      .select({
        userId: profiles.id,
        fullName: profiles.fullName,
        srn: profiles.srn,
      })
      .from(clubMembers)
      .innerJoin(profiles, eq(clubMembers.userId, profiles.id))
      .where(
        and(eq(clubMembers.clubId, club.id), eq(clubMembers.status, "ACTIVE")),
      ),
    dbAdmin
      .select({
        domainId: questionBankItems.domainId,
        difficulty: questionBankItems.difficulty,
      })
      .from(questionBankItems)
      .where(
        and(
          eq(questionBankItems.clubId, club.id),
          eq(questionBankItems.isActive, true),
        ),
      ),
    dbAdmin
      .select()
      .from(forms)
      .where(
        and(
          eq(forms.ownerType, "RECRUITMENT_DRIVE"),
          eq(forms.ownerId, drive.id),
        ),
      )
      .limit(1),
  ]);

  let form = formRows[0];
  if (!form) {
    [form] = await dbAdmin
      .insert(forms)
      .values({
        clubId: club.id,
        ownerType: "RECRUITMENT_DRIVE",
        ownerId: drive.id,
        title: `${drive.title} Form`,
      })
      .returning();
  }

  const fieldRows = await dbAdmin
    .select()
    .from(formFields)
    .where(eq(formFields.formId, form.id))
    .orderBy(asc(formFields.sortOrder));

  const domainMap = new Map(domains.map((d) => [d.id, d.name]));
  const evalsByRound = new Map<string, string[]>();
  for (const ev of evalRows) {
    const arr = evalsByRound.get(ev.roundId) ?? [];
    arr.push(ev.userId);
    evalsByRound.set(ev.roundId, arr);
  }

  const bankCountsByDomain: Record<
    string,
    { easy: number; medium: number; hard: number }
  > = {};
  for (const b of bankRows) {
    const entry = bankCountsByDomain[b.domainId] ?? {
      easy: 0,
      medium: 0,
      hard: 0,
    };
    if (b.difficulty === "EASY") entry.easy++;
    else if (b.difficulty === "MEDIUM") entry.medium++;
    else entry.hard++;
    bankCountsByDomain[b.domainId] = entry;
  }

  const roundIds = roundRows.map((r) => r.id);
  const [quizQuestionRows, quizAttemptRows] =
    roundIds.length > 0
      ? await Promise.all([
          dbAdmin
            .select()
            .from(quizQuestions)
            .where(inArray(quizQuestions.roundId, roundIds))
            .orderBy(asc(quizQuestions.sortOrder)),
          dbAdmin
            .select({ roundId: quizAttempts.roundId })
            .from(quizAttempts)
            .where(inArray(quizAttempts.roundId, roundIds)),
        ])
      : [[], []];

  const posTitleMap = new Map(posRows.map((p) => [p.id, p.title]));
  const quizQuestionsByRound = new Map<string, typeof quizQuestionRows>();
  for (const q of quizQuestionRows) {
    const list = quizQuestionsByRound.get(q.roundId) ?? [];
    list.push(q);
    quizQuestionsByRound.set(q.roundId, list);
  }
  const attemptCountsByRound = new Map<string, number>();
  for (const a of quizAttemptRows) {
    attemptCountsByRound.set(
      a.roundId,
      (attemptCountsByRound.get(a.roundId) ?? 0) + 1,
    );
  }

  return (
    <DriveBuilder
      clubId={club.id}
      clubSlug={club.slug}
      drive={{
        id: drive.id,
        title: drive.title,
        slug: drive.slug,
        description: drive.description ?? "",
        status: drive.status as "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED",
        opensAt: toLocalDatetimeInput(drive.opensAt),
        closesAt: toLocalDatetimeInput(drive.closesAt),
        maxRolesPerApplicant: drive.maxRolesPerApplicant,
        dualRoleOfferPolicy: drive.dualRoleOfferPolicy as
          | "ALLOW_MULTIPLE"
          | "PICK_ONE",
        anonymousR1: drive.anonymousR1,
      }}
      formId={form.id}
      domains={domains}
      roles={roles}
      positions={posRows.map((p) => ({
        id: p.id,
        title: p.title,
        domainId: p.domainId,
        domainName: domainMap.get(p.domainId) ?? "General",
        seats: p.seats,
        targetRoleId: p.targetRoleId,
        openToAll: p.openToAll,
        allowedCampuses: p.allowedCampuses,
        allowedBranches: p.allowedBranches,
        allowedSemesters: p.allowedSemesters,
        rounds: roundRows
          .filter((r) => r.positionId === p.id)
          .map((r) => ({
            id: r.id,
            name: r.name,
            mode: r.mode as "ASYNC_FORM" | "ONLINE" | "OFFLINE",
            defaultVenue: r.defaultVenue ?? "",
            defaultMeetingUrl: r.defaultMeetingUrl ?? "",
            evaluatorUserIds: evalsByRound.get(r.id) ?? [],
            easy: r.questionRecipeJson?.easy ?? 0,
            medium: r.questionRecipeJson?.medium ?? 0,
            hard: r.questionRecipeJson?.hard ?? 0,
            tagsText: (r.questionRecipeJson?.tags ?? []).join(", "),
          })),
      }))}
      fields={fieldRows.map((f) => ({
        clientId: f.id,
        id: f.id,
        positionId: f.positionId,
        fieldType: f.fieldType,
        label: f.label,
        helpText: f.helpText ?? "",
        isRequired: f.isRequired,
        choicesText: (f.optionsJson?.choices ?? []).join("\n"),
        scaleMin: f.optionsJson?.scaleMin ?? 1,
        scaleMax: f.optionsJson?.scaleMax ?? 5,
        minLength: f.validationJson?.minLength,
        maxLength: f.validationJson?.maxLength,
        showWhenDependsOnId: f.validationJson?.showWhen?.dependsOnFieldId,
        showWhenOperator: f.validationJson?.showWhen?.operator,
        showWhenValue: f.validationJson?.showWhen?.value,
      }))}
      evaluators={memberRows}
      bankCountsByDomain={bankCountsByDomain}
      roundQuizzes={roundRows.map((r) => ({
        roundId: r.id,
        label: `${posTitleMap.get(r.positionId) ?? "Role"} — R${r.roundNumber}: ${r.name}`,
        durationMinutes: r.quizDurationMinutes ?? 0,
        attemptCount: attemptCountsByRound.get(r.id) ?? 0,
        questions: (quizQuestionsByRound.get(r.id) ?? []).map((q) => ({
          clientId: q.id,
          prompt: q.prompt,
          options: q.optionsJson,
          correctOptionIndex: q.correctOptionIndex,
          points: q.points,
        })),
      }))}
    />
  );
}
