"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { dbAdmin } from "@/db";
import { clubDomains, questionBankItems } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  assertClubPermission,
  isActiveClubApplicant,
} from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";

export interface QuestionBankActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  questionId?: string;
}

const upsertQuestionSchema = z.object({
  clubId: z.string().uuid(),
  clubSlug: z.string().min(1),
  questionId: z.string().uuid().optional().or(z.literal("")),
  domainId: z.string().uuid("Select a domain"),
  positionHint: z
    .string()
    .trim()
    .max(120, "Position hint max 120 characters")
    .optional()
    .default(""),
  prompt: z
    .string()
    .trim()
    .min(5, "Question prompt must be at least 5 characters")
    .max(4000, "Question prompt must be at most 4000 characters"),
  referenceAnswer: z
    .string()
    .trim()
    .min(1, "Reference answer is required")
    .max(8000, "Reference answer must be at most 8000 characters"),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]),
  tags: z.array(z.string()).max(20).default([]),
  isActive: z.boolean().default(true),
});

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim().toLowerCase();
    if (!clean || clean.length > 40 || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export async function upsertQuestionAction(input: {
  clubId: string;
  clubSlug: string;
  questionId?: string;
  domainId: string;
  positionHint?: string;
  prompt: string;
  referenceAnswer: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  tags: string[];
  isActive: boolean;
}): Promise<QuestionBankActionResult> {
  const parsed = upsertQuestionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid question input.",
    };
  }

  const data = parsed.data;
  const ctx = await getAuthContext();
  if (!ctx) {
    return { ok: false, error: "Authentication required." };
  }

  try {
    await assertClubPermission(ctx, data.clubId, "question_bank.manage", {
      domainId: data.domainId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  if (await isActiveClubApplicant(ctx.effectiveUserId, data.clubId)) {
    return {
      ok: false,
      error:
        "Question bank is locked while you have an active application in an open or closed drive for this club.",
    };
  }

  const [domain] = await dbAdmin
    .select({ id: clubDomains.id })
    .from(clubDomains)
    .where(
      and(
        eq(clubDomains.id, data.domainId),
        eq(clubDomains.clubId, data.clubId),
      ),
    )
    .limit(1);

  if (!domain) {
    return { ok: false, error: "Selected domain does not belong to this club." };
  }

  const normalizedTags = normalizeTags(data.tags);
  const cleanHint = data.positionHint.trim() || null;

  if (data.questionId) {
    const [existing] = await dbAdmin
      .select({
        id: questionBankItems.id,
        domainId: questionBankItems.domainId,
      })
      .from(questionBankItems)
      .where(
        and(
          eq(questionBankItems.id, data.questionId),
          eq(questionBankItems.clubId, data.clubId),
        ),
      )
      .limit(1);

    if (!existing) {
      return { ok: false, error: "Question not found." };
    }

    if (existing.domainId !== data.domainId) {
      try {
        await assertClubPermission(ctx, data.clubId, "question_bank.manage", {
          domainId: existing.domainId,
        });
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    }

    await dbAdmin
      .update(questionBankItems)
      .set({
        domainId: data.domainId,
        positionHint: cleanHint,
        prompt: data.prompt,
        referenceAnswer: data.referenceAnswer,
        difficulty: data.difficulty,
        tags: normalizedTags,
        isActive: data.isActive,
        updatedAt: new Date(),
      })
      .where(eq(questionBankItems.id, existing.id));

    revalidatePath(`/club/${data.clubSlug}/question-bank`);
    return {
      ok: true,
      questionId: existing.id,
      message: "Question updated.",
    };
  }

  const [created] = await dbAdmin
    .insert(questionBankItems)
    .values({
      clubId: data.clubId,
      domainId: data.domainId,
      positionHint: cleanHint,
      prompt: data.prompt,
      referenceAnswer: data.referenceAnswer,
      difficulty: data.difficulty,
      tags: normalizedTags,
      isActive: data.isActive,
      createdBy: ctx.effectiveUserId,
    })
    .returning({ id: questionBankItems.id });

  revalidatePath(`/club/${data.clubSlug}/question-bank`);
  return {
    ok: true,
    questionId: created.id,
    message: "Question added to domain bank.",
  };
}

export async function deleteQuestionAction(input: {
  clubId: string;
  clubSlug: string;
  questionId: string;
}): Promise<QuestionBankActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) {
    return { ok: false, error: "Authentication required." };
  }

  const [existing] = await dbAdmin
    .select({
      id: questionBankItems.id,
      domainId: questionBankItems.domainId,
      prompt: questionBankItems.prompt,
    })
    .from(questionBankItems)
    .where(
      and(
        eq(questionBankItems.id, input.questionId),
        eq(questionBankItems.clubId, input.clubId),
      ),
    )
    .limit(1);

  if (!existing) {
    return { ok: false, error: "Question not found." };
  }

  try {
    await assertClubPermission(ctx, input.clubId, "question_bank.manage", {
      domainId: existing.domainId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  if (await isActiveClubApplicant(ctx.effectiveUserId, input.clubId)) {
    return {
      ok: false,
      error:
        "Question bank is locked while you have an active application in this club.",
    };
  }

  await dbAdmin
    .delete(questionBankItems)
    .where(eq(questionBankItems.id, existing.id));

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "question_bank.delete",
    targetType: "question_bank_item",
    targetId: existing.id,
    diffJson: {
      domainId: existing.domainId,
      promptPreview: existing.prompt.slice(0, 120),
    },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${input.clubSlug}/question-bank`);
  return { ok: true, message: "Question deleted." };
}
