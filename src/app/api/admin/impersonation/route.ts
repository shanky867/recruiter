import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { dbAdmin } from "@/db";
import { profiles } from "@/db/schema";
import {
  getImpersonationCookieName,
  signImpersonationToken,
  verifyImpersonationToken,
} from "@/lib/auth/impersonation";
import { createServerSupabaseClient } from "@/lib/auth/supabase-server";
import { appendAuditLog } from "@/lib/security/audit";
import { checkRateLimit } from "@/lib/security/rate-limit";

async function extractIp(): Promise<string> {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    "unknown"
  );
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [realActor] = await dbAdmin
    .select()
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);

  if (!realActor || !realActor.isSuperAdmin || realActor.isBanned) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  let intent = "";
  let targetUserId = "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as {
      intent?: string;
      targetUserId?: string;
    };
    intent = body.intent ?? "";
    targetUserId = body.targetUserId ?? "";
  } else {
    const fd = await request.formData();
    intent = String(fd.get("intent") ?? "");
    targetUserId = String(fd.get("targetUserId") ?? "");
  }

  const cookieName = getImpersonationCookieName();
  const cookieStore = await cookies();
  const ip = await extractIp();

  if (intent === "exit") {
    const existing = cookieStore.get(cookieName)?.value;
    const parsed = existing ? verifyImpersonationToken(existing) : null;
    cookieStore.delete(cookieName);

    if (parsed) {
      await appendAuditLog({
        actorUserId: realActor.id,
        impersonatedUserId: parsed.targetUserId,
        action: "admin.impersonation.end",
        targetType: "user",
        targetId: parsed.targetUserId,
        ip,
      });
    }

    return NextResponse.redirect(new URL("/admin", request.url), 303);
  }

  if (intent === "start") {
    if (cookieStore.get(cookieName)?.value) {
      return NextResponse.json(
        { error: "Already impersonating a user; exit first." },
        { status: 400 },
      );
    }

    const rate = await checkRateLimit(`imp:${realActor.id}`, 10, 3600);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Impersonation rate limit exceeded (10/hr)." },
        { status: 429 },
      );
    }

    if (!targetUserId) {
      return NextResponse.json(
        { error: "targetUserId is required" },
        { status: 400 },
      );
    }

    const [target] = await dbAdmin
      .select()
      .from(profiles)
      .where(eq(profiles.id, targetUserId))
      .limit(1);

    if (!target || target.isSuperAdmin || target.isBanned || target.anonymizedAt) {
      return NextResponse.json(
        { error: "Cannot impersonate Super-Admins, banned, or deleted users." },
        { status: 403 },
      );
    }

    const token = signImpersonationToken({
      realActorId: realActor.id,
      targetUserId: target.id,
      ttlSeconds: 1800,
    });

    cookieStore.set(cookieName, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 1800,
    });

    await appendAuditLog({
      actorUserId: realActor.id,
      impersonatedUserId: target.id,
      action: "admin.impersonation.start",
      targetType: "user",
      targetId: target.id,
      diffJson: { targetSrn: target.srn, ttlSeconds: 1800 },
      ip,
    });

    return NextResponse.redirect(new URL("/dashboard", request.url), 303);
  }

  return NextResponse.json({ error: "Invalid intent" }, { status: 400 });
}
