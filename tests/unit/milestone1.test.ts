import { describe, expect, it } from "vitest";
import { withUserContext, type AppDatabase, type TransactionExecutor } from "@/db";
import {
  signImpersonationToken,
  verifyImpersonationToken,
} from "@/lib/auth/impersonation";
import {
  PRESET_CLUB_ROLES,
  canManageRoleRank,
  hasEffectivePermission,
  resolveEffectivePermissions,
} from "@/lib/rbac/constants";
import { getWindowStart, isRateLimited } from "@/lib/security/rate-limit";
import {
  httpsUrlSchema,
  normalizeSrn,
  srnSchema,
} from "@/lib/security/validators";
import {
  getAccessibleTextColor,
  getContrastRatio,
  isValidHexColor,
} from "@/lib/utils/contrast";
import { generateUuidV7 } from "@/lib/utils/uuidv7";

describe("PESU SRN & HTTPS URL validators", () => {
  it("normalizes and accepts valid RR/EC UG/PG SRNs", () => {
    expect(normalizeSrn("  pes1ug24cs042 ")).toBe("PES1UG24CS042");
    expect(srnSchema.parse("pes2ug23ec118")).toBe("PES2UG23EC118");
    expect(srnSchema.parse("PES1PG24MCA007")).toBe("PES1PG24MCA007");
  });

  it("rejects malformed or non-PESU SRNs", () => {
    expect(srnSchema.safeParse("PES3UG24CS001").success).toBe(false);
    expect(srnSchema.safeParse("1RV21CS001").success).toBe(false);
    expect(srnSchema.safeParse("PES1UG24CS").success).toBe(false);
  });

  it("enforces strict https:// URLs without embedded credentials", () => {
    expect(httpsUrlSchema.safeParse("https://github.com/pesu").success).toBe(true);
    expect(httpsUrlSchema.safeParse("http://github.com/pesu").success).toBe(false);
    expect(httpsUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(
      httpsUrlSchema.safeParse("https://user:pass@example.com").success,
    ).toBe(false);
  });
});

describe("UUIDv7 generator", () => {
  it("produces RFC-9562 v7 UUIDs that are strictly monotonic", () => {
    const ids = Array.from({ length: 200 }, () => generateUuidV7());
    for (let i = 0; i < ids.length; i++) {
      expect(ids[i]).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      if (i > 0) {
        expect(ids[i] > ids[i - 1]).toBe(true);
      }
    }
  });
});

describe("WCAG contrast helper", () => {
  it("picks accessible foreground text >= 4.5:1 for light and dark club colors", () => {
    expect(isValidHexColor("#2563EB")).toBe(true);
    expect(isValidHexColor("blue")).toBe(false);

    const darkFg = getAccessibleTextColor("#FACC15"); // bright yellow
    expect(darkFg).toBe("#0F172A");
    expect(getContrastRatio("#FACC15", darkFg)).toBeGreaterThanOrEqual(4.5);

    const lightFg = getAccessibleTextColor("#1D4ED8"); // deep blue
    expect(lightFg).toBe("#FFFFFF");
    expect(getContrastRatio("#1D4ED8", lightFg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Guarded impersonation token HMAC", () => {
  const secret = "0123456789abcdef0123456789abcdef";

  it("signs, verifies, and rejects tampered or expired tokens", () => {
    const token = signImpersonationToken(
      {
        realActorId: "11111111-1111-7111-8111-111111111111",
        targetUserId: "22222222-2222-7222-8222-222222222222",
        ttlSeconds: 1800,
        nowSeconds: 1_000_000,
      },
      secret,
    );

    const valid = verifyImpersonationToken(token, {
      nowSeconds: 1_000_500,
      secretOverride: secret,
    });
    expect(valid?.realActorId).toBe("11111111-1111-7111-8111-111111111111");
    expect(valid?.targetUserId).toBe("22222222-2222-7222-8222-222222222222");

    const expired = verifyImpersonationToken(token, {
      nowSeconds: 1_001_800,
      secretOverride: secret,
    });
    expect(expired).toBeNull();

    const tampered = `${token.slice(0, -1)}X`;
    expect(
      verifyImpersonationToken(tampered, {
        nowSeconds: 1_000_500,
        secretOverride: secret,
      }),
    ).toBeNull();
  });
});

describe("RBAC preset roles & additive union", () => {
  it("separates applicant.export and question_bank.manage from Interviewers", () => {
    const interviewer = PRESET_CLUB_ROLES.find((r) => r.slug === "interviewer");
    expect(interviewer).toBeDefined();
    expect(interviewer?.permissions).toContain("interview.evaluate");
    expect(interviewer?.permissions).toContain("interview.schedule.assigned");
    expect(interviewer?.permissions).not.toContain("applicant.export");
    expect(interviewer?.permissions).not.toContain("question_bank.manage");
    expect(interviewer?.permissions).not.toContain("decision.finalize");
  });

  it("resolves additive multi-role permissions with domain scoping and rank ceiling", () => {
    const leadRole = PRESET_CLUB_ROLES.find((r) => r.slug === "domain-lead")!;
    const memberRole = PRESET_CLUB_ROLES.find((r) => r.slug === "member")!;

    const access = resolveEffectivePermissions([
      {
        rank: leadRole.rank,
        scopeDomainId: "domain-tech",
        permissions: leadRole.permissions,
      },
      {
        rank: memberRole.rank,
        scopeDomainId: null,
        permissions: memberRole.permissions,
      },
    ]);

    expect(access.maxRank).toBe(60);
    expect(hasEffectivePermission(access, "club.directory.view")).toBe(true);
    expect(hasEffectivePermission(access, "drive.manage", "domain-tech")).toBe(
      true,
    );
    expect(hasEffectivePermission(access, "drive.manage", "domain-design")).toBe(
      false,
    );
    expect(canManageRoleRank(80, 60)).toBe(true);
    expect(canManageRoleRank(80, 80)).toBe(false);
    expect(canManageRoleRank(80, 100)).toBe(false);
  });
});

describe("Rate limit & withUserContext RLS wrapper", () => {
  it("computes aligned windows and enforces count ceiling", () => {
    const start = getWindowStart(65_000, 60);
    expect(start.getTime()).toBe(60_000);
    expect(isRateLimited(5, 5)).toBe(false);
    expect(isRateLimited(6, 5)).toBe(true);
  });

  it("sets Postgres authenticated role and jwt sub claim inside transaction", async () => {
    const executedStatements: string[] = [];

    const mockTx = {
      execute: async (query: { queryChunks?: unknown[] }) => {
        executedStatements.push(JSON.stringify(query));
        return [];
      },
    } as unknown as AppDatabase;

    const mockExecutor: TransactionExecutor = {
      transaction: async <T>(fn: (tx: AppDatabase) => Promise<T>) => fn(mockTx),
    };

    const targetUserId = "01941234-5678-7abc-8def-1234567890ab";
    const result = await withUserContext(
      targetUserId,
      async () => "ok",
      mockExecutor,
    );

    expect(result).toBe("ok");
    expect(executedStatements).toHaveLength(1);
    expect(executedStatements[0]).toContain("set_config('role', 'authenticated', true)");
    expect(executedStatements[0]).toContain("request.jwt.claim.sub");
    expect(executedStatements[0]).toContain(targetUserId);
    expect(executedStatements[0]).toContain("request.jwt.claim.role");
  });

  it("rejects non-UUID user IDs in withUserContext", async () => {
    await expect(
      withUserContext("not-a-uuid", async () => "fail"),
    ).rejects.toThrow("Invalid effectiveUserId");
  });
});
