import { desc, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import { auditLogs, profiles } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  AuthorizationError,
  assertClubPermission,
  getClubBySlug,
} from "@/lib/rbac/server";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export default async function ClubAuditLogPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  try {
    await assertClubPermission(ctx, club.id, "audit.view");
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return (
        <Card className="p-6 text-sm text-red-700 dark:text-red-300">
          403 — You need the <code>audit.view</code> permission to view the club
          audit log.
        </Card>
      );
    }
    throw e;
  }

  const logs = await dbAdmin
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.clubId, club.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);

  const userIds = Array.from(
    new Set(
      logs
        .flatMap((l) => [l.actorUserId, l.impersonatedUserId])
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const userRows =
    userIds.length > 0
      ? await dbAdmin
          .select({
            id: profiles.id,
            fullName: profiles.fullName,
            srn: profiles.srn,
          })
          .from(profiles)
          .where(inArray(profiles.id, userIds))
      : [];
  const userMap = new Map(userRows.map((u) => [u.id, u]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Club Audit Log</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Append-only security trail for {club.name} (latest 100 events across
          decisions, exports, question set regenerations, COI flags, and role
          changes).
        </p>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <tr>
              <th className="p-3">Time (IST)</th>
              <th className="p-3">Action</th>
              <th className="p-3">Actor</th>
              <th className="p-3">Target</th>
              <th className="p-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-sm text-slate-500">
                  No audit events recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((entry) => {
                const actor = userMap.get(entry.actorUserId);
                const impersonated = entry.impersonatedUserId
                  ? userMap.get(entry.impersonatedUserId)
                  : null;
                return (
                  <tr key={entry.id} className="align-top">
                    <td className="whitespace-nowrap p-3 text-slate-500">
                      {entry.createdAt.toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        dateStyle: "short",
                        timeStyle: "medium",
                      })}
                    </td>
                    <td className="p-3">
                      <Badge variant="outline">{entry.action}</Badge>
                    </td>
                    <td className="p-3">
                      <span>
                        {actor
                          ? `${actor.fullName}${actor.srn ? ` (${actor.srn})` : ""}`
                          : entry.actorUserId}
                      </span>
                      {impersonated && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          Impersonating: {impersonated.fullName}
                        </p>
                      )}
                    </td>
                    <td className="p-3 font-mono text-[11px]">
                      {entry.targetType}
                      {entry.targetId ? `:${entry.targetId.slice(0, 8)}…` : ""}
                    </td>
                    <td className="p-3">
                      <details>
                        <summary className="cursor-pointer font-medium text-blue-600 hover:underline dark:text-blue-400">
                          JSON diff
                        </summary>
                        <pre className="mt-1 max-w-md overflow-x-auto rounded bg-slate-100 p-2 text-[11px] dark:bg-slate-900">
                          {JSON.stringify(entry.diffJson, null, 2)}
                        </pre>
                      </details>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
