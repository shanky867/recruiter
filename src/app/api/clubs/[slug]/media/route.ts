import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { dbAdmin } from "@/db";
import { clubs } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { createAdminSupabaseClient } from "@/lib/auth/supabase-server";
import {
  AuthorizationError,
  assertClubPermission,
  getClubBySlug,
} from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";
import {
  validateClubMediaBuffer,
  type ClubMediaKind,
} from "@/lib/security/media";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const club = await getClubBySlug(slug);
  if (!club) {
    return NextResponse.json({ error: "Club not found" }, { status: 404 });
  }

  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, club.id, "club.settings.edit");
  } catch (e) {
    const status = e instanceof AuthorizationError ? e.status : 403;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }

  const formData = await request.formData();
  const kindRaw = String(formData.get("kind") ?? "");
  const file = formData.get("file");

  if (kindRaw !== "logo" && kindRaw !== "banner") {
    return NextResponse.json({ error: "Invalid media kind" }, { status: 400 });
  }
  const kind: ClubMediaKind = kindRaw;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing image file" }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validation = validateClubMediaBuffer(bytes, kind);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const ext =
    validation.mime === "image/webp"
      ? "webp"
      : validation.mime === "image/png"
        ? "png"
        : "jpg";
  const objectPath = `${club.id}/${kind}-${Date.now()}.${ext}`;

  const adminSupabase = createAdminSupabaseClient();
  const { error: uploadError } = await adminSupabase.storage
    .from("club-assets")
    .upload(objectPath, bytes, {
      contentType: validation.mime,
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Storage upload failed: ${uploadError.message}` },
      { status: 500 },
    );
  }

  const { data: publicUrlData } = adminSupabase.storage
    .from("club-assets")
    .getPublicUrl(objectPath);

  const publicUrl = publicUrlData.publicUrl;
  await dbAdmin
    .update(clubs)
    .set(
      kind === "logo"
        ? { logoUrl: publicUrl, updatedAt: new Date() }
        : { bannerUrl: publicUrl, updatedAt: new Date() },
    )
    .where(eq(clubs.id, club.id));

  const hdrs = await headers();
  await appendAuditLog({
    clubId: club.id,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "club.settings.edit",
    targetType: "club",
    targetId: club.id,
    diffJson: { mediaKind: kind, bytes: bytes.byteLength },
    ip: hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });

  return NextResponse.json({ ok: true, url: publicUrl });
}
