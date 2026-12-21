"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { dbAdmin, withUserContext } from "@/db";
import { clubAnnouncements, clubDomains, clubs } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { assertClubPermission } from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";
import { parseAndSanitizeClubThemeCss } from "@/lib/security/club-theme";
import {
  announcementSchema,
  wizardPayloadSchema,
  type WizardPayloadInput,
} from "@/lib/security/club-validators";

export interface ClubActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

function slugifyDomain(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "domain";
}

export async function saveClubWizardAction(
  payload: WizardPayloadInput,
): Promise<ClubActionResult> {
  const parsed = wizardPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid club settings",
    };
  }

  const data = parsed.data;
  const parsedTheme = parseAndSanitizeClubThemeCss(data.customThemeCss ?? "");
  if (!parsedTheme.ok) {
    return {
      ok: false,
      error: parsedTheme.error ?? "Invalid custom theme CSS",
    };
  }

  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, data.clubId, "club.settings.edit");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [club] = await dbAdmin
    .select({ id: clubs.id, slug: clubs.slug })
    .from(clubs)
    .where(eq(clubs.id, data.clubId))
    .limit(1);

  if (!club) {
    return { ok: false, error: "Club not found" };
  }

  const cleanSocials: Record<string, string> = {};
  for (const [key, val] of Object.entries(data.socialLinks)) {
    if (val) cleanSocials[key] = val;
  }

  await withUserContext(ctx!.effectiveUserId, async (tx) => {
    await tx
      .update(clubs)
      .set({
        name: data.name,
        category: data.category,
        campus: data.campus,
        tagline: data.tagline || null,
        description: data.description || null,
        vision: data.vision || null,
        accentColor: data.accentColor,
        customThemeCss: parsedTheme.sanitizedCss || null,
        socialLinksJson: cleanSocials,
        wizardCompletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(clubs.id, data.clubId));

    if (data.newDomains.length > 0) {
      const existing = await tx
        .select({ slug: clubDomains.slug })
        .from(clubDomains)
        .where(eq(clubDomains.clubId, data.clubId));

      const usedSlugs = new Set(existing.map((e) => e.slug));
      let sortOrder = existing.length;

      for (const dom of data.newDomains) {
        const baseSlug = slugifyDomain(dom.name);
        let candidateSlug = baseSlug;
        let idx = 2;
        while (usedSlugs.has(candidateSlug)) {
          candidateSlug = `${baseSlug}-${idx++}`;
        }
        usedSlugs.add(candidateSlug);

        await tx.insert(clubDomains).values({
          clubId: data.clubId,
          name: dom.name,
          slug: candidateSlug,
          description: dom.description || null,
          sortOrder: sortOrder++,
        });
      }
    }
  });

  const hdrs = await headers();
  await appendAuditLog({
    clubId: club.id,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "club.settings.edit",
    targetType: "club",
    targetId: club.id,
    diffJson: {
      accentColor: data.accentColor,
      addedDomains: data.newDomains.map((d) => d.name),
    },
    ip: hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });

  revalidatePath(`/club/${club.slug}`);
  revalidatePath(`/c/${club.slug}`);
  revalidatePath("/clubs");
  return { ok: true, message: "Club profile and theme saved." };
}

export async function createAnnouncementAction(
  _prev: ClubActionResult,
  formData: FormData,
): Promise<ClubActionResult> {
  const domainRaw = String(formData.get("domainId") ?? "").trim();
  const parsed = announcementSchema.safeParse({
    clubId: formData.get("clubId"),
    domainId: domainRaw === "" ? null : domainRaw,
    title: formData.get("title"),
    body: formData.get("body"),
    visibility: formData.get("visibility"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid announcement",
    };
  }

  const data = parsed.data;
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, data.clubId, "club.announcements.manage", {
      domainId: data.domainId ?? null,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  await withUserContext(ctx!.effectiveUserId, async (tx) => {
    await tx.insert(clubAnnouncements).values({
      clubId: data.clubId,
      domainId: data.domainId ?? null,
      title: data.title,
      body: data.body,
      visibility: data.visibility,
      createdBy: ctx!.effectiveUserId,
    });
  });

  revalidatePath(`/club`);
  revalidatePath(`/c`);
  return { ok: true, message: "Announcement published." };
}

export async function deleteAnnouncementAction(
  clubId: string,
  announcementId: string,
): Promise<ClubActionResult> {
  const ctx = await getAuthContext();
  const [row] = await dbAdmin
    .select({ domainId: clubAnnouncements.domainId })
    .from(clubAnnouncements)
    .where(
      and(
        eq(clubAnnouncements.id, announcementId),
        eq(clubAnnouncements.clubId, clubId),
      ),
    )
    .limit(1);

  if (!row) {
    return { ok: false, error: "Announcement not found." };
  }

  try {
    await assertClubPermission(ctx, clubId, "club.announcements.manage", {
      domainId: row.domainId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  await withUserContext(ctx!.effectiveUserId, async (tx) => {
    await tx
      .delete(clubAnnouncements)
      .where(
        and(
          eq(clubAnnouncements.id, announcementId),
          eq(clubAnnouncements.clubId, clubId),
        ),
      );
  });

  revalidatePath(`/club`);
  revalidatePath(`/c`);
  return { ok: true, message: "Announcement removed." };
}
