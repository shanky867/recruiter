"use server";

import { randomBytes } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { dbAdmin } from "@/db";
import { profiles } from "@/db/schema";
import { getImpersonationCookieName } from "@/lib/auth/impersonation";
import { authenticateWithPesuAuth } from "@/lib/auth/pesu-auth";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from "@/lib/auth/supabase-server";
import { checkRateLimit } from "@/lib/security/rate-limit";

export interface AuthActionState {
  error?: string;
}

const pesuLoginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Enter your PESU SRN, PRN, or PESU email")
    .max(96),
  password: z
    .string()
    .min(1, "Enter your PESU Academy password")
    .max(128),
  dpdpConsent: z.literal(true, {
    message:
      "You must accept the DPDP privacy & portal consent notice to sign in.",
  }),
  next: z.string().optional().default(""),
});

async function getClientIp(): Promise<string> {
  const hdrs = await headers();
  const forwarded = hdrs.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return hdrs.get("x-real-ip") ?? "unknown";
}

function getSafeRedirectPath(rawNext: string): string {
  const trimmed = rawNext.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  return "/dashboard";
}

export async function pesuLoginAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const ip = await getClientIp();
  const parsed = pesuLoginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
    dpdpConsent: formData.get("dpdpConsent") === "on",
    next: formData.get("next") ?? "",
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid login details.",
    };
  }

  const { username, password, next } = parsed.data;
  let destination = "/dashboard";

  try {
    const rate = await checkRateLimit(
      `login:${ip}:${username.toLowerCase()}`,
      10,
      900,
    );
    if (!rate.allowed) {
      return {
        error: "Too many login attempts. Please wait 15 minutes.",
      };
    }

    const authResult = await authenticateWithPesuAuth({ username, password });
    if (!authResult.ok) {
      return { error: authResult.error };
    }

    const pesuProfile = authResult.profile;
    const adminClient = createAdminSupabaseClient();

    const lookupConds = [eq(profiles.srn, pesuProfile.srn)];
    if (pesuProfile.prn && pesuProfile.prn !== pesuProfile.srn) {
      lookupConds.push(eq(profiles.srn, pesuProfile.prn));
    }

    const [existing] = await dbAdmin
      .select()
      .from(profiles)
      .where(lookupConds.length > 1 ? or(...lookupConds) : lookupConds[0])
      .limit(1);

    let authUserEmail: string;

    if (existing) {
      if (existing.isBanned || existing.anonymizedAt) {
        return { error: "This account has been suspended or deleted." };
      }

      const promotedSuperAdmin =
        existing.isSuperAdmin || pesuProfile.isSuperAdmin;

      await dbAdmin
        .update(profiles)
        .set({
          srn: pesuProfile.srn,
          fullName: pesuProfile.fullName,
          email:
            existing.email.endsWith(".local") &&
            !pesuProfile.email.endsWith(".local")
              ? pesuProfile.email
              : existing.email,
          phone: pesuProfile.phone ?? existing.phone,
          campus: pesuProfile.campus,
          branch: pesuProfile.branch,
          semester: pesuProfile.semester,
          isSuperAdmin: promotedSuperAdmin,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, existing.id));

      const { data: authLookup, error: lookupError } =
        await adminClient.auth.admin.getUserById(existing.id);

      if (authLookup.user?.email) {
        authUserEmail = authLookup.user.email;
      } else if (lookupError && lookupError.status !== 404) {
        return { error: "Unable to resolve authentication identity." };
      } else {
        // Profile exists without a matching auth.users row; recreate it with the same ID.
        const randomSecret = randomBytes(32).toString("hex");
        const fallbackEmail = `${pesuProfile.srn.toLowerCase()}@pesu.clubs.local`;
        const preferredEmail =
          !pesuProfile.email.endsWith(".local")
            ? pesuProfile.email
            : existing.email;

        let recreatedEmail: string | null = null;
        const firstTry = await adminClient.auth.admin.createUser({
          id: existing.id,
          email: preferredEmail,
          password: randomSecret,
          email_confirm: true,
        });
        if (firstTry.data.user?.email) {
          recreatedEmail = firstTry.data.user.email;
        } else if (preferredEmail !== fallbackEmail) {
          const secondTry = await adminClient.auth.admin.createUser({
            id: existing.id,
            email: fallbackEmail,
            password: randomSecret,
            email_confirm: true,
          });
          if (secondTry.data.user?.email) {
            recreatedEmail = secondTry.data.user.email;
          }
        }

        if (!recreatedEmail) {
          return { error: "Unable to resolve authentication identity." };
        }
        authUserEmail = recreatedEmail;
      }
    } else {
      const randomSecret = randomBytes(32).toString("hex");
      const fallbackEmail = `${pesuProfile.srn.toLowerCase()}@pesu.clubs.local`;

      let createdUserId: string | null = null;
      let resolvedAuthEmail = pesuProfile.email;

      const firstTry = await adminClient.auth.admin.createUser({
        email: resolvedAuthEmail,
        password: randomSecret,
        email_confirm: true,
      });

      if (firstTry.data.user) {
        createdUserId = firstTry.data.user.id;
      } else if (resolvedAuthEmail !== fallbackEmail) {
        resolvedAuthEmail = fallbackEmail;
        const secondTry = await adminClient.auth.admin.createUser({
          email: resolvedAuthEmail,
          password: randomSecret,
          email_confirm: true,
        });
        if (secondTry.data.user) {
          createdUserId = secondTry.data.user.id;
        }
      }

      if (!createdUserId) {
        return {
          error:
            firstTry.error?.message ??
            "Could not provision your portal account.",
        };
      }

      try {
        await dbAdmin.insert(profiles).values({
          id: createdUserId,
          srn: pesuProfile.srn,
          fullName: pesuProfile.fullName,
          email: pesuProfile.email,
          phone: pesuProfile.phone,
          campus: pesuProfile.campus,
          branch: pesuProfile.branch,
          semester: pesuProfile.semester,
          isSuperAdmin: pesuProfile.isSuperAdmin,
          dpdpConsentAt: new Date(),
        });
      } catch (insertError) {
        await adminClient.auth.admin.deleteUser(createdUserId);
        throw insertError;
      }

      authUserEmail = resolvedAuthEmail;
    }

    const { data: linkData, error: linkError } =
      await adminClient.auth.admin.generateLink({
        type: "magiclink",
        email: authUserEmail,
      });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkError || !hashedToken) {
      return {
        error: "PESU credentials verified, but session creation failed.",
      };
    }

    const supabase = await createServerSupabaseClient();
    const { error: otpError } = await supabase.auth.verifyOtp({
      token_hash: hashedToken,
      type: "magiclink",
    });

    if (otpError) {
      return { error: "Unable to establish authenticated session." };
    }

    destination = getSafeRedirectPath(next);
  } catch (err) {
    console.error("pesuLoginAction failed", err);
    return { error: "Unable to sign in right now. Please try again." };
  }

  redirect(destination);
}

// Preserve export name for any existing caller importing loginAction
export const loginAction = pesuLoginAction;

export async function logoutAction(): Promise<void> {
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  }
  const cookieStore = await cookies();
  cookieStore.delete(getImpersonationCookieName());
  redirect("/login");
}
