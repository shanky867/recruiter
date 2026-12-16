import { and, desc, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import { clubDomains, questionBankItems } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  hasEffectivePermission,
  hasPermissionAnywhere,
} from "@/lib/rbac/constants";
import {
  getClubBySlug,
  getUserClubAccess,
  isActiveClubApplicant,
} from "@/lib/rbac/server";
import { Card } from "@/components/ui/card";
import { QuestionBankManager } from "@/components/question-bank/question-bank-manager";

export default async function ClubQuestionBankPage({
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
  if (!access || !hasPermissionAnywhere(access, "question_bank.manage")) {
    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-red-700 dark:text-red-300">
          403 — Question Bank Access Denied
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          You need the <code>question_bank.manage</code> permission to view or
          edit domain interview questions.
        </p>
      </Card>
    );
  }

  if (await isActiveClubApplicant(ctx.effectiveUserId, club.id)) {
    return (
      <Card className="border-amber-300 bg-amber-50 p-6 dark:border-amber-800 dark:bg-amber-950/30">
        <h1 className="text-lg font-semibold text-amber-900 dark:text-amber-200">
          Conflict of Interest Isolation Active
        </h1>
        <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">
          You currently have an active application in an open or closed
          recruitment drive for {club.name}. Question bank visibility is
          blocked until your application is withdrawn or archived.
        </p>
      </Card>
    );
  }

  const allDomains = await dbAdmin
    .select({
      id: clubDomains.id,
      name: clubDomains.name,
    })
    .from(clubDomains)
    .where(eq(clubDomains.clubId, club.id))
    .orderBy(clubDomains.sortOrder, clubDomains.name);

  const permittedDomains = allDomains.filter((d) =>
    hasEffectivePermission(access, "question_bank.manage", d.id),
  );
  const permittedDomainIds = permittedDomains.map((d) => d.id);
  const domainNameById = new Map(permittedDomains.map((d) => [d.id, d.name]));

  const rows =
    permittedDomainIds.length > 0
      ? await dbAdmin
          .select()
          .from(questionBankItems)
          .where(
            and(
              eq(questionBankItems.clubId, club.id),
              inArray(questionBankItems.domainId, permittedDomainIds),
            ),
          )
          .orderBy(desc(questionBankItems.updatedAt))
      : [];

  const serialized = rows.map((q) => ({
    id: q.id,
    domainId: q.domainId,
    domainName: domainNameById.get(q.domainId) ?? "Domain",
    positionHint: q.positionHint,
    prompt: q.prompt,
    referenceAnswer: q.referenceAnswer,
    difficulty: q.difficulty as "EASY" | "MEDIUM" | "HARD",
    tags: q.tags,
    isActive: q.isActive,
    updatedAt: q.updatedAt.toISOString(),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Domain Question Bank</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage domain-scoped questions and reference rubrics for{" "}
          {club.name}. Interviewers cannot browse this bank directly unless
          granted bank management rights.
        </p>
      </div>

      {permittedDomains.length === 0 ? (
        <Card className="p-6 text-sm text-slate-500">
          No domains found for {club.name}. Create domains in the Club Setup
          Wizard first.
        </Card>
      ) : (
        <QuestionBankManager
          clubId={club.id}
          clubSlug={club.slug}
          domains={permittedDomains}
          initialQuestions={serialized}
        />
      )}
    </div>
  );
}
