import { and, desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NotificationsCard } from "@/components/dashboard/notifications-card";
import { OfferResponseButtons } from "@/components/dashboard/offer-response-buttons";
import { SelfBookSlots } from "@/components/dashboard/self-book-slots";
import { SlotRescheduleButton } from "@/components/dashboard/slot-reschedule-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { dbAdmin, withUserContext } from "@/db";
import {
  applications,
  clubMembers,
  clubs,
  drivePositions,
  driveRounds,
  eventRegistrations,
  events,
  interviewSlots,
  notifications,
  quizAttempts,
  recruitmentDrives,
  roundSlotOffers,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { canEditApplication } from "@/lib/recruitment/eligibility";
import { JITSI_MODERATOR_HINT } from "@/lib/recruitment/jitsi";

export default async function DashboardPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const [memberships, myApps, myNotifications, myEventRegs] = await Promise.all([
    withUserContext(ctx.effectiveUserId, async (tx) =>
      tx
        .select({
          memberId: clubMembers.id,
          status: clubMembers.status,
          clubId: clubs.id,
          clubName: clubs.name,
          clubSlug: clubs.slug,
          campus: clubs.campus,
        })
        .from(clubMembers)
        .innerJoin(clubs, eq(clubMembers.clubId, clubs.id))
        .where(eq(clubMembers.userId, ctx.effectiveUserId)),
    ),
    dbAdmin
      .select({
        id: applications.id,
        status: applications.status,
        lateOverrideUntil: applications.lateOverrideUntil,
        offerExpiresAt: applications.offerExpiresAt,
        currentRoundId: applications.currentRoundId,
        positionTitle: drivePositions.title,
        driveTitle: recruitmentDrives.title,
        driveSlug: recruitmentDrives.slug,
        driveStatus: recruitmentDrives.status,
        dualRoleOfferPolicy: recruitmentDrives.dualRoleOfferPolicy,
        closesAt: recruitmentDrives.closesAt,
        clubName: clubs.name,
        clubSlug: clubs.slug,
      })
      .from(applications)
      .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
      .innerJoin(
        recruitmentDrives,
        eq(applications.driveId, recruitmentDrives.id),
      )
      .innerJoin(clubs, eq(applications.clubId, clubs.id))
      .where(eq(applications.applicantUserId, ctx.effectiveUserId))
      .orderBy(desc(applications.updatedAt)),
    withUserContext(ctx.effectiveUserId, async (tx) =>
      tx
        .select()
        .from(notifications)
        .where(eq(notifications.userId, ctx.effectiveUserId))
        .orderBy(desc(notifications.createdAt))
        .limit(15),
    ),
    dbAdmin
      .select({
        regId: eventRegistrations.id,
        status: eventRegistrations.status,
        checkinToken: eventRegistrations.checkinToken,
        certificateIssuedAt: eventRegistrations.certificateIssuedAt,
        eventTitle: events.title,
        eventSlug: events.slug,
        startsAt: events.startsAt,
        clubName: clubs.name,
        clubSlug: clubs.slug,
      })
      .from(eventRegistrations)
      .innerJoin(events, eq(eventRegistrations.eventId, events.id))
      .innerJoin(clubs, eq(eventRegistrations.clubId, clubs.id))
      .where(eq(eventRegistrations.userId, ctx.effectiveUserId))
      .orderBy(desc(events.startsAt))
      .limit(15),
  ]);

  const appRoundIds = Array.from(
    new Set(
      myApps
        .map((a) => a.currentRoundId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const myAppIds = myApps.map((a) => a.id);

  const [roundRows, slotRows, openOfferRows, attemptRows] = await Promise.all([
    appRoundIds.length > 0
      ? dbAdmin
          .select({
            id: driveRounds.id,
            name: driveRounds.name,
            roundNumber: driveRounds.roundNumber,
            quizDurationMinutes: driveRounds.quizDurationMinutes,
          })
          .from(driveRounds)
          .where(inArray(driveRounds.id, appRoundIds))
      : Promise.resolve([]),
    myAppIds.length > 0
      ? dbAdmin
          .select()
          .from(interviewSlots)
          .where(
            and(
              eq(interviewSlots.applicantUserId, ctx.effectiveUserId),
              inArray(interviewSlots.applicationId, myAppIds),
              inArray(interviewSlots.status, [
                "SCHEDULED",
                "RESCHEDULE_REQUESTED",
              ]),
            ),
          )
          .orderBy(desc(interviewSlots.createdAt))
      : Promise.resolve([]),
    appRoundIds.length > 0
      ? dbAdmin
          .select()
          .from(roundSlotOffers)
          .where(
            and(
              inArray(roundSlotOffers.roundId, appRoundIds),
              eq(roundSlotOffers.status, "OPEN"),
            ),
          )
          .orderBy(roundSlotOffers.startsAt)
      : Promise.resolve([]),
    myAppIds.length > 0
      ? dbAdmin
          .select()
          .from(quizAttempts)
          .where(
            and(
              eq(quizAttempts.applicantUserId, ctx.effectiveUserId),
              inArray(quizAttempts.applicationId, myAppIds),
            ),
          )
      : Promise.resolve([]),
  ]);

  const roundMap = new Map(roundRows.map((r) => [r.id, r]));
  const slotMap = new Map<string, (typeof slotRows)[number]>();
  for (const s of slotRows) {
    if (!slotMap.has(s.applicationId)) {
      slotMap.set(s.applicationId, s);
    }
  }
  const openOffersByRound = new Map<string, (typeof openOfferRows)>();
  for (const offer of openOfferRows) {
    const list = openOffersByRound.get(offer.roundId) ?? [];
    list.push(offer);
    openOffersByRound.set(offer.roundId, list);
  }
  const attemptByAppRound = new Map(
    attemptRows.map((a) => [`${a.applicationId}:${a.roundId}`, a]),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--fg)]">
            {ctx.profile.fullName}
          </h1>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            {ctx.profile.srn} · {ctx.profile.campus} · {ctx.profile.branch} · Sem{" "}
            {ctx.profile.semester}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/clubs">
            <Button variant="outline" size="sm">
              Clubs
            </Button>
          </Link>
          <Link href="/dashboard/privacy">
            <Button variant="outline" size="sm">
              Privacy
            </Button>
          </Link>
          {ctx.isSuperAdminEffective && (
            <Link href="/admin">
              <Button size="sm">Admin Console</Button>
            </Link>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>My Applications ({myApps.length})</CardTitle>
          <CardDescription>
            Track round progress, edit answers before the deadline, and respond
            to offers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {myApps.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-400">
              You haven&apos;t applied to any drives yet.{" "}
              <Link
                href="/clubs"
                className="font-medium text-blue-600 hover:underline"
              >
                Explore open PESU drives →
              </Link>
            </div>
          ) : (
            myApps.map((app) => {
              const round = app.currentRoundId
                ? roundMap.get(app.currentRoundId)
                : null;
              const editCheck = canEditApplication({
                status: app.status,
                driveStatus: app.driveStatus,
                closesAt: app.closesAt,
                lateOverrideUntil: app.lateOverrideUntil,
                currentRoundNumber: round?.roundNumber ?? 1,
              });

              const slot = slotMap.get(app.id);

              return (
                <div
                  key={app.id}
                  className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">
                          {app.clubName} — {app.positionTitle}
                        </span>
                        <Badge
                          variant={
                            app.status === "ACCEPTED" || app.status === "OFFERED"
                              ? "success"
                              : app.status === "REJECTED"
                                ? "destructive"
                                : "default"
                          }
                        >
                          {app.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        {app.driveTitle}
                        {round ? ` · Current stage: R${round.roundNumber} (${round.name})` : ""}
                      </p>
                    </div>

                    <div className="flex gap-2">
                      <Link href={`/c/${app.clubSlug}/drives/${app.driveSlug}/apply`}>
                        <Button size="sm" variant="outline">
                          {editCheck.editable ? "Edit Application" : "View Submission"}
                        </Button>
                      </Link>
                    </div>
                  </div>

                  {app.status === "OFFERED" && (
                    <OfferResponseButtons
                      applicationId={app.id}
                      clubName={app.clubName}
                      positionTitle={app.positionTitle}
                      pickOnePolicy={app.dualRoleOfferPolicy === "PICK_ONE"}
                      offerExpiresAtIso={
                        app.offerExpiresAt
                          ? app.offerExpiresAt.toISOString()
                          : null
                      }
                    />
                  )}

                  {slot && (
                    <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs dark:border-blue-900 dark:bg-blue-950/30">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={
                              slot.status === "RESCHEDULE_REQUESTED"
                                ? "warning"
                                : "default"
                            }
                          >
                            {slot.status === "RESCHEDULE_REQUESTED"
                              ? "Reschedule Requested"
                              : "Interview Scheduled"}
                          </Badge>
                          <Badge variant="outline">{slot.mode}</Badge>
                          <span className="font-medium">
                            {slot.startsAt.toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}{" "}
                            IST
                          </span>
                          {slot.venueRoom && (
                            <span className="text-slate-600 dark:text-slate-300">
                              · Venue: {slot.venueRoom}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {slot.meetingUrl && (
                            <a
                              href={slot.meetingUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Button size="sm">Join Meeting ↗</Button>
                            </a>
                          )}
                          {slot.status === "SCHEDULED" && (
                            <SlotRescheduleButton slotId={slot.id} />
                          )}
                        </div>
                      </div>

                      {slot.isJitsi && (
                        <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                          {JITSI_MODERATOR_HINT}
                        </p>
                      )}

                      {slot.status === "RESCHEDULE_REQUESTED" &&
                        slot.rescheduleReason && (
                          <p className="mt-1.5 text-amber-800 dark:text-amber-300">
                            Your note: &ldquo;{slot.rescheduleReason}&rdquo;
                          </p>
                        )}
                    </div>
                  )}

                  {round &&
                    ["SUBMITTED", "SHORTLISTED", "WAITLISTED"].includes(
                      app.status,
                    ) &&
                    (!slot || slot.status === "RESCHEDULE_REQUESTED") && (
                      <SelfBookSlots
                        applicationId={app.id}
                        offers={(openOffersByRound.get(round.id) ?? []).map(
                          (o) => ({
                            offerId: o.id,
                            mode: o.mode,
                            startsAtIso: o.startsAt.toISOString(),
                            venueRoom: o.venueRoom,
                          }),
                        )}
                      />
                    )}

                  {round &&
                    round.quizDurationMinutes &&
                    round.quizDurationMinutes > 0 &&
                    ["SUBMITTED", "SHORTLISTED", "WAITLISTED"].includes(
                      app.status,
                    ) && (() => {
                      const attempt = attemptByAppRound.get(
                        `${app.id}:${round.id}`,
                      );
                      return (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-purple-200 bg-purple-50/70 p-3 text-xs dark:border-purple-900 dark:bg-purple-950/30">
                          <div>
                            <p className="font-semibold text-purple-950 dark:text-purple-200">
                              Timed Assessment: {round.name} (
                              {round.quizDurationMinutes} min)
                            </p>
                            {attempt && attempt.status !== "IN_PROGRESS" ? (
                              <p className="text-purple-800 dark:text-purple-300">
                                {attempt.status} · Score:{" "}
                                <strong>
                                  {attempt.autoScore ?? 0}/{attempt.maxScore ?? 0}
                                </strong>
                              </p>
                            ) : (
                              <p className="text-purple-800 dark:text-purple-300">
                                {attempt
                                  ? "Attempt in progress — resume before timer ends."
                                  : "Timer starts once you open the quiz."}
                              </p>
                            )}
                          </div>
                          {(!attempt || attempt.status === "IN_PROGRESS") && (
                            <Link href={`/dashboard/quiz/${app.id}/${round.id}`}>
                              <Button size="sm">
                                {attempt ? "Resume Timed Quiz" : "Start Timed Quiz"}
                              </Button>
                            </Link>
                          )}
                        </div>
                      );
                    })()}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            My Event Registrations &amp; Certificates ({myEventRegs.length})
          </CardTitle>
          <CardDescription>
            Quick access to your event QR check-in passes and verified
            participation certificates.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {myEventRegs.length === 0 ? (
            <p className="text-sm text-slate-500">
              You have not registered for any club events yet.
            </p>
          ) : (
            myEventRegs.map((ev) => (
              <div
                key={ev.regId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">
                      {ev.clubName} — {ev.eventTitle}
                    </span>
                    <Badge
                      variant={
                        ev.status === "ATTENDED"
                          ? "success"
                          : ev.status === "WAITLISTED"
                            ? "warning"
                            : "default"
                      }
                    >
                      {ev.status}
                    </Badge>
                  </div>
                  <p className="text-slate-500">
                    {ev.startsAt.toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    IST · Pass Code:{" "}
                    <span className="font-mono font-semibold">
                      {ev.checkinToken}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link href={`/c/${ev.clubSlug}/events/${ev.eventSlug}`}>
                    <Button size="sm" variant="outline">
                      Event &amp; QR Pass
                    </Button>
                  </Link>
                  {ev.certificateIssuedAt && (
                    <Link href={`/dashboard/certificates/${ev.regId}`}>
                      <Button size="sm">View Certificate</Button>
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>My Club Memberships</CardTitle>
            <CardDescription>
              Clubs you belong to across PES University.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {memberships.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No club memberships yet.
              </p>
            ) : (
              memberships.map((m) => (
                <div
                  key={m.memberId}
                  className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                >
                  <div>
                    <Link
                      href={`/club/${m.clubSlug}/overview`}
                      className="font-medium hover:text-blue-600 hover:underline"
                    >
                      {m.clubName}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {m.campus} Campus · /c/{m.clubSlug}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={m.status === "ACTIVE" ? "success" : "secondary"}
                    >
                      {m.status}
                    </Badge>
                    {m.status === "ACTIVE" && (
                      <Link href={`/club/${m.clubSlug}/overview`}>
                        <Button size="sm" variant="outline">
                          Workspace
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <NotificationsCard
          notifications={myNotifications.map((n) => ({
            id: n.id,
            title: n.title,
            body: n.body,
            readAt: n.readAt ? n.readAt.toISOString() : null,
            createdAt: n.createdAt.toISOString(),
          }))}
        />
      </div>
    </div>
  );
}
