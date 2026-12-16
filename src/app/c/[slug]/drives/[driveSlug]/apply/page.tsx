import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import {
  ApplyForm,
  type ApplyPositionItem,
} from "@/components/drives/apply-form";
import { dbAdmin } from "@/db";
import {
  applications,
  clubDomains,
  clubs,
  drivePositions,
  driveRounds,
  formFields,
  forms,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  canEditApplication,
  checkPositionEligibility,
} from "@/lib/recruitment/eligibility";
import { getAccessibleTextColor } from "@/lib/utils/contrast";

export default async function DriveApplyPage({
  params,
}: {
  params: Promise<{ slug: string; driveSlug: string }>;
}) {
  const { slug, driveSlug } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const [club] = await dbAdmin
    .select()
    .from(clubs)
    .where(and(eq(clubs.slug, slug), eq(clubs.status, "ACTIVE")))
    .limit(1);

  if (!club) notFound();

  const [drive] = await dbAdmin
    .select()
    .from(recruitmentDrives)
    .where(
      and(
        eq(recruitmentDrives.clubId, club.id),
        eq(recruitmentDrives.slug, driveSlug),
      ),
    )
    .limit(1);

  if (!drive) notFound();

  const [positions, domains, existingApps, formRows] = await Promise.all([
    dbAdmin
      .select()
      .from(drivePositions)
      .where(eq(drivePositions.driveId, drive.id))
      .orderBy(asc(drivePositions.sortOrder)),
    dbAdmin
      .select({ id: clubDomains.id, name: clubDomains.name })
      .from(clubDomains)
      .where(eq(clubDomains.clubId, club.id)),
    dbAdmin
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.driveId, drive.id),
          eq(applications.applicantUserId, ctx.effectiveUserId),
          ne(applications.status, "WITHDRAWN"),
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

  const form = formRows[0];
  const fields = form
    ? await dbAdmin
        .select()
        .from(formFields)
        .where(eq(formFields.formId, form.id))
        .orderBy(asc(formFields.sortOrder))
    : [];

  const roundIds = existingApps
    .map((a) => a.currentRoundId)
    .filter((id): id is string => Boolean(id));
  const roundRows =
    roundIds.length > 0
      ? await dbAdmin
          .select({ id: driveRounds.id, roundNumber: driveRounds.roundNumber })
          .from(driveRounds)
          .where(inArray(driveRounds.id, roundIds))
      : [];
  const roundNumMap = new Map(roundRows.map((r) => [r.id, r.roundNumber]));

  const domainMap = new Map(domains.map((d) => [d.id, d.name]));
  const appByPos = new Map(existingApps.map((a) => [a.positionId, a]));

  const positionItems: ApplyPositionItem[] = positions.map((pos) => {
    const elig = checkPositionEligibility(ctx.profile, pos);
    const existing = appByPos.get(pos.id);
    const currentRoundNum = existing?.currentRoundId
      ? (roundNumMap.get(existing.currentRoundId) ?? 1)
      : 1;
    const editCheck = existing
      ? canEditApplication({
          status: existing.status,
          driveStatus: drive.status,
          closesAt: drive.closesAt,
          lateOverrideUntil: existing.lateOverrideUntil,
          currentRoundNumber: currentRoundNum,
        })
      : { editable: drive.status === "OPEN" };

    return {
      id: pos.id,
      title: pos.title,
      domainName: domainMap.get(pos.domainId) ?? "General",
      seats: pos.seats,
      eligible: elig.eligible,
      reasons: elig.reasons,
      existingStatus: existing?.status ?? null,
      editable: editCheck.editable,
      lockReason: editCheck.editable ? undefined : editCheck.reason,
    };
  });

  const initialAnswers = existingApps[0]?.answersJson ?? {};

  return (
    <ApplyForm
      clubName={club.name}
      clubAccent={club.accentColor}
      clubAccentFg={getAccessibleTextColor(club.accentColor)}
      driveId={drive.id}
      driveTitle={drive.title}
      closesAt={drive.closesAt ? drive.closesAt.toISOString() : null}
      maxRoles={drive.maxRolesPerApplicant}
      positions={positionItems}
      fields={fields.map((f) => ({
        id: f.id,
        positionId: f.positionId,
        fieldType: f.fieldType,
        label: f.label,
        helpText: f.helpText,
        isRequired: f.isRequired,
        optionsJson: f.optionsJson,
        validationJson: f.validationJson,
      }))}
      initialSelectedPositionIds={existingApps.map((a) => a.positionId)}
      initialAnswers={initialAnswers}
      userId={ctx.effectiveUserId}
    />
  );
}
