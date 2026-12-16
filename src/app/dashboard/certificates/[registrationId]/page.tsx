import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import { clubs, eventRegistrations, events, profiles } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import { getUserClubAccess } from "@/lib/rbac/server";
import { PrintCertificateButton } from "@/components/events/print-certificate-button";

export default async function CertificatePage({
  params,
}: {
  params: Promise<{ registrationId: string }>;
}) {
  const { registrationId } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const [row] = await dbAdmin
    .select({
      reg: eventRegistrations,
      event: events,
      club: clubs,
      attendee: profiles,
    })
    .from(eventRegistrations)
    .innerJoin(events, eq(eventRegistrations.eventId, events.id))
    .innerJoin(clubs, eq(eventRegistrations.clubId, clubs.id))
    .innerJoin(profiles, eq(eventRegistrations.userId, profiles.id))
    .where(and(eq(eventRegistrations.id, registrationId)))
    .limit(1);

  if (!row || !row.reg.certificateIssuedAt) notFound();

  const isOwner = row.reg.userId === ctx.effectiveUserId;
  const access = !isOwner
    ? await getUserClubAccess(ctx.effectiveUserId, row.club.id)
    : null;
  const canInspect =
    isOwner ||
    ctx.isSuperAdminEffective ||
    Boolean(access && hasEffectivePermission(access, "event.manage"));

  if (!canInspect) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-red-200 p-6 text-sm text-red-700">
        403 — You are not permitted to view this certificate.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <Link
          href="/dashboard"
          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          &larr; Back to Dashboard
        </Link>
        <PrintCertificateButton />
      </div>

      <div
        className="rounded-2xl border-4 p-10 text-center shadow-sm print:border-2 print:shadow-none"
        style={{ borderColor: row.club.accentColor }}
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
          PES University · {row.club.name}
        </p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight">
          Certificate of Participation
        </h1>
        <p className="mt-6 text-sm text-slate-600 dark:text-slate-300">
          This certifies that
        </p>
        <p className="mt-2 text-2xl font-bold">{row.attendee.fullName}</p>
        <p className="mt-1 font-mono text-xs text-slate-500">
          {row.attendee.srn ?? ""} · {row.attendee.campus} Campus ·{" "}
          {row.attendee.branch}
        </p>

        <p className="mt-6 text-sm text-slate-600 dark:text-slate-300">
          actively participated in
        </p>
        <p className="mt-2 text-xl font-semibold">{row.event.title}</p>
        <p className="mt-1 text-xs text-slate-500">
          Held on{" "}
          {row.event.startsAt.toLocaleDateString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "long",
          })}
          {row.event.venue ? ` at ${row.event.venue}` : ""}
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800">
          <span>
            Issued:{" "}
            {row.reg.certificateIssuedAt.toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
              dateStyle: "medium",
            })}
          </span>
          <span className="font-mono">
            Verification ID: {row.reg.checkinToken}-{row.reg.id.slice(-6).toUpperCase()}
          </span>
        </div>
      </div>
    </div>
  );
}
