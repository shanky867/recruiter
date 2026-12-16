import { and, asc, desc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import {
  clubMembers,
  EVENT_TYPES,
  eventRegistrations,
  events,
  eventTasks,
  financeLedgerEntries,
  formFields,
  forms,
  profiles,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import {
  AuthorizationError,
  assertClubPermission,
  getClubBySlug,
} from "@/lib/rbac/server";
import { Card } from "@/components/ui/card";
import { EventManager } from "@/components/events/event-manager";

function toLocalDatetimeInput(d: Date): string {
  const ist = new Date(d.getTime() + 5.5 * 60 * 60_000);
  return ist.toISOString().slice(0, 16);
}

export default async function EventManagePage({
  params,
}: {
  params: Promise<{ slug: string; eventId: string }>;
}) {
  const { slug, eventId } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  let access;
  try {
    access = await assertClubPermission(ctx, club.id, "event.manage");
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return (
        <Card className="p-6 text-sm text-red-700">
          403 — Missing <code>event.manage</code> permission.
        </Card>
      );
    }
    throw e;
  }

  const [ev] = await dbAdmin
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.clubId, club.id)))
    .limit(1);

  if (!ev) notFound();

  const [formRows, taskRows, memberRows, regRows, ledgerRows] =
    await Promise.all([
      dbAdmin
        .select()
        .from(forms)
        .where(
          and(eq(forms.ownerType, "EVENT"), eq(forms.ownerId, ev.id)),
        )
        .limit(1),
      dbAdmin
        .select()
        .from(eventTasks)
        .where(eq(eventTasks.eventId, ev.id))
        .orderBy(asc(eventTasks.isCompleted), asc(eventTasks.createdAt)),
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
          reg: eventRegistrations,
          fullName: profiles.fullName,
          srn: profiles.srn,
          email: profiles.email,
        })
        .from(eventRegistrations)
        .innerJoin(profiles, eq(eventRegistrations.userId, profiles.id))
        .where(eq(eventRegistrations.eventId, ev.id))
        .orderBy(desc(eventRegistrations.createdAt)),
      dbAdmin
        .select()
        .from(financeLedgerEntries)
        .where(
          and(
            eq(financeLedgerEntries.clubId, club.id),
            eq(financeLedgerEntries.eventId, ev.id),
          ),
        )
        .orderBy(desc(financeLedgerEntries.entryDate)),
    ]);

  let form = formRows[0];
  if (!form) {
    [form] = await dbAdmin
      .insert(forms)
      .values({
        clubId: club.id,
        ownerType: "EVENT",
        ownerId: ev.id,
        title: `${ev.title} Registration Form`,
      })
      .returning();
  }

  const fieldRows = await dbAdmin
    .select()
    .from(formFields)
    .where(eq(formFields.formId, form.id))
    .orderBy(asc(formFields.sortOrder));

  const memberNameMap = new Map(memberRows.map((m) => [m.userId, m.fullName]));

  return (
    <EventManager
      clubId={club.id}
      clubSlug={club.slug}
      canApprove={hasEffectivePermission(access, "club.settings.edit")}
      formId={form.id}
      event={{
        id: ev.id,
        title: ev.title,
        slug: ev.slug,
        eventType: ev.eventType as (typeof EVENT_TYPES)[number],
        visibility: ev.visibility as "PUBLIC" | "INTERNAL",
        status: ev.status as
          | "DRAFT"
          | "PENDING_APPROVAL"
          | "PUBLISHED"
          | "COMPLETED"
          | "CANCELLED",
        mode: ev.mode as "ONLINE" | "OFFLINE" | "HYBRID",
        startsAtLocal: toLocalDatetimeInput(ev.startsAt),
        endsAtLocal: toLocalDatetimeInput(ev.endsAt),
        venue: ev.venue ?? "",
        meetingUrl: ev.meetingUrl ?? "",
        capacity: ev.capacity !== null ? String(ev.capacity) : "",
        budgetRupees: (ev.budgetAllocatedPaise / 100).toString(),
        budgetAllocatedPaise: ev.budgetAllocatedPaise,
        description: ev.description ?? "",
        postEventSummary: ev.postEventSummary ?? "",
      }}
      fields={fieldRows.map((f) => ({
        clientId: f.id,
        id: f.id,
        positionId: null,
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
      tasks={taskRows.map((t) => ({
        id: t.id,
        title: t.title,
        assigneeName: t.assigneeUserId
          ? (memberNameMap.get(t.assigneeUserId) ?? null)
          : null,
        dueAtIso: t.dueAt ? t.dueAt.toISOString() : null,
        isCompleted: t.isCompleted,
      }))}
      members={memberRows}
      registrations={regRows.map((r) => ({
        id: r.reg.id,
        fullName: r.fullName,
        srn: r.srn,
        email: r.email,
        status: r.reg.status,
        checkinToken: r.reg.checkinToken,
        checkedInAtIso: r.reg.checkedInAt
          ? r.reg.checkedInAt.toISOString()
          : null,
        certificateIssuedAtIso: r.reg.certificateIssuedAt
          ? r.reg.certificateIssuedAt.toISOString()
          : null,
      }))}
      ledgerEntries={ledgerRows.map((l) => ({
        id: l.id,
        entryType: l.entryType,
        category: l.category,
        amountPaise: l.amountPaise,
        description: l.description,
        status: l.status,
        entryDateIso: l.entryDate.toISOString(),
      }))}
    />
  );
}
