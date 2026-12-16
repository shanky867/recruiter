import { asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import { eventRegistrations, events } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import { getClubBySlug, getUserClubAccess } from "@/lib/rbac/server";
import { EventsHub } from "@/components/events/events-hub";

export default async function ClubEventsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  const access = await getUserClubAccess(ctx.effectiveUserId, club.id);
  if (!access) redirect(`/c/${club.slug}`);

  const [eventRows, regRows] = await Promise.all([
    dbAdmin
      .select()
      .from(events)
      .where(eq(events.clubId, club.id))
      .orderBy(asc(events.startsAt)),
    dbAdmin
      .select({
        eventId: eventRegistrations.eventId,
        status: eventRegistrations.status,
      })
      .from(eventRegistrations)
      .where(eq(eventRegistrations.clubId, club.id)),
  ]);

  const regCounts = new Map<string, number>();
  for (const r of regRows) {
    if (r.status === "CANCELLED") continue;
    regCounts.set(r.eventId, (regCounts.get(r.eventId) ?? 0) + 1);
  }

  return (
    <EventsHub
      clubId={club.id}
      clubSlug={club.slug}
      canManageEvents={hasEffectivePermission(access, "event.manage")}
      canApproveEvents={hasEffectivePermission(access, "club.settings.edit")}
      events={eventRows.map((ev) => ({
        id: ev.id,
        title: ev.title,
        slug: ev.slug,
        eventType: ev.eventType,
        visibility: ev.visibility,
        status: ev.status,
        mode: ev.mode,
        startsAtIso: ev.startsAt.toISOString(),
        endsAtIso: ev.endsAt.toISOString(),
        venue: ev.venue,
        capacity: ev.capacity,
        budgetAllocatedPaise: ev.budgetAllocatedPaise,
        registrationCount: regCounts.get(ev.id) ?? 0,
      }))}
    />
  );
}
