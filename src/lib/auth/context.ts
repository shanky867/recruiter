import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { dbAdmin } from "@/db";
import { profiles } from "@/db/schema";
import {
  getImpersonationCookieName,
  verifyImpersonationToken,
} from "./impersonation";
import { createServerSupabaseClient } from "./supabase-server";

export type UserProfile = typeof profiles.$inferSelect;

export interface AuthContext {
  realActorId: string;
  effectiveUserId: string;
  isImpersonating: boolean;
  isSuperAdminEffective: boolean;
  impersonationMinutesLeft: number | null;
  profile: UserProfile;
}

/**
 * Resolve the authenticated user and effective impersonation context.
 * Uses `supabase.auth.getUser()` (server-verified JWT) and reads authorization
 * flags exclusively from Postgres `profiles`, never `user_metadata`.
 */
export const getAuthContext = cache(
  async (): Promise<AuthContext | null> => {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  const supabase = await createServerSupabaseClient();
  // Verifies ES256 JWT locally via cached JWKS (falls back to getUser() if HS*).
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (error || typeof userId !== "string" || !userId) return null;

  const [realProfile] = await dbAdmin
    .select()
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  if (!realProfile || realProfile.isBanned || realProfile.anonymizedAt) {
    return null;
  }

  const cookieStore = await cookies();
  const impCookie = cookieStore.get(getImpersonationCookieName())?.value;

  if (impCookie && realProfile.isSuperAdmin) {
    const parsed = verifyImpersonationToken(impCookie);
    if (parsed && parsed.realActorId === realProfile.id) {
      const [targetProfile] = await dbAdmin
        .select()
        .from(profiles)
        .where(eq(profiles.id, parsed.targetUserId))
        .limit(1);

      if (
        targetProfile &&
        !targetProfile.isSuperAdmin &&
        !targetProfile.isBanned &&
        !targetProfile.anonymizedAt
      ) {
        return {
          realActorId: realProfile.id,
          effectiveUserId: targetProfile.id,
          isImpersonating: true,
          isSuperAdminEffective: false, // Super-Admin privileges stripped while impersonating
          impersonationMinutesLeft: Math.max(
            0,
            Math.ceil((parsed.exp * 1000 - Date.now()) / 60000),
          ),
          profile: targetProfile,
        };
      }
    }
  }

  return {
    realActorId: realProfile.id,
    effectiveUserId: realProfile.id,
    isImpersonating: false,
    isSuperAdminEffective: realProfile.isSuperAdmin,
    impersonationMinutesLeft: null,
    profile: realProfile,
  };
});
