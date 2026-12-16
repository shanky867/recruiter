import { and, asc, count, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { dbAdmin } from "@/db";
import {
  clubs,
  eventRegistrations,
  events,
  formFields,
  forms,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { canRegisterForEvent } from "@/lib/phase2/events";
import { getUserClubAccess } from "@/lib/rbac/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EventRegisterForm } from "@/components/events/event-register-form";

function checkRegistrationStatus(input: {
  status: string;
  visibility: string;
  isClubMember: boolean;
  capacity: number | null;
  registeredCount: number;
  endsAt: Date;
}) {
  return canRegisterForEvent({ ...input, now: new Date() });
}

export default async function PublicEventPage({
  params,
}: {
  params: Promise<{ slug: string; eventSlug: string }>;
}) {
  const { slug, eventSlug } = await params;

  const [row] = await dbAdmin
    .select({
      club: clubs,
      event: events,
    })
    .from(events)
    .innerJoin(clubs, eq(events.clubId, clubs.id))
    .where(and(eq(clubs.slug, slug), eq(events.slug, eventSlug)))
    .limit(1);

  if (!row || row.club.status !== "ACTIVE") notFound();

  const ctx = await getAuthContext();
  const access = ctx
    ? await getUserClubAccess(ctx.effectiveUserId, row.club.id)
    : null;

  if (
    row.event.status === "DRAFT" ||
    row.event.status === "PENDING_APPROVAL"
  ) {
    if (!access) notFound();
  }

  if (row.event.visibility === "INTERNAL" && !access) {
    return (
      <Card className="mx-auto max-w-lg p-6 text-center text-sm">
        <p className="font-semibold">Members-Only Event</p>
        <p className="mt-1 text-slate-600 dark:text-slate-400">
          This event is restricted to active members of {row.club.name}.
        </p>
      </Card>
    );
  }

  const [formRows, regCountRow, existingRegRows] = await Promise.all([
    dbAdmin
      .select()
      .from(forms)
      .where(and(eq(forms.ownerType, "EVENT"), eq(forms.ownerId, row.event.id)))
      .limit(1),
    dbAdmin
      .select({ total: count() })
      .from(eventRegistrations)
      .where(
        and(
          eq(eventRegistrations.eventId, row.event.id),
          inArray(eventRegistrations.status, ["REGISTERED", "ATTENDED"]),
        ),
      ),
    ctx
      ? dbAdmin
          .select()
          .from(eventRegistrations)
          .where(
            and(
              eq(eventRegistrations.eventId, row.event.id),
              eq(eventRegistrations.userId, ctx.effectiveUserId),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
  ]);

  const fieldRows = formRows[0]
    ? await dbAdmin
        .select()
        .from(formFields)
        .where(eq(formFields.formId, formRows[0].id))
        .orderBy(asc(formFields.sortOrder))
    : [];

  const regCheck = checkRegistrationStatus({
    status: row.event.status,
    visibility: row.event.visibility,
    isClubMember: Boolean(access),
    capacity: row.event.capacity,
    registeredCount: Number(regCountRow[0]?.total ?? 0),
    endsAt: row.event.endsAt,
  });

  const existing = existingRegRows[0];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href={`/c/${row.club.slug}`}
          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          &larr; {row.club.name}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{row.event.title}</h1>
          <Badge variant="outline">{row.event.eventType}</Badge>
          <Badge variant="outline">{row.event.mode}</Badge>
          <Badge
            variant={row.event.status === "PUBLISHED" ? "success" : "secondary"}
          >
            {row.event.status}
          </Badge>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Schedule &amp; Venue</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            <strong>When:</strong>{" "}
            {row.event.startsAt.toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
              dateStyle: "medium",
              timeStyle: "short",
            })}{" "}
            –{" "}
            {row.event.endsAt.toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
              timeStyle: "short",
            })}{" "}
            IST
          </p>
          {row.event.venue && (
            <p>
              <strong>Venue:</strong> {row.event.venue}
            </p>
          )}
          {row.event.meetingUrl && (
            <p>
              <strong>Meeting Link:</strong>{" "}
              <a
                href={row.event.meetingUrl}
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 hover:underline"
              >
                {row.event.meetingUrl}
              </a>
            </p>
          )}
          {row.event.capacity && (
            <p>
              <strong>Seats:</strong> {Number(regCountRow[0]?.total ?? 0)} /{" "}
              {row.event.capacity}
            </p>
          )}
          {row.event.description && (
            <p className="pt-2 whitespace-pre-wrap text-slate-600 dark:text-slate-300">
              {row.event.description}
            </p>
          )}
          {row.event.postEventSummary && (
            <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-900">
              <p className="text-xs font-semibold uppercase text-slate-500">
                Post-Event Summary
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm">
                {row.event.postEventSummary}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <EventRegisterForm
        eventId={row.event.id}
        clubSlug={row.club.slug}
        canRegister={regCheck.ok}
        blockReason={regCheck.error}
        isSignedIn={Boolean(ctx)}
        fields={fieldRows.map((f) => ({
          id: f.id,
          positionId: f.positionId,
          fieldType: f.fieldType,
          label: f.label,
          helpText: f.helpText,
          isRequired: f.isRequired,
          optionsJson: f.optionsJson,
          validationJson: f.validationJson,
        }))}
        existingRegistration={
          existing
            ? {
                id: existing.id,
                status: existing.status,
                checkinToken: existing.checkinToken,
                certificateIssuedAtIso: existing.certificateIssuedAt
                  ? existing.certificateIssuedAt.toISOString()
                  : null,
              }
            : null
        }
      />
    </div>
  );
}
