import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import {
  buildAnonymizedProfilePatch,
  isDrivePurgeEligible,
  isRejectedPurgeableStatus,
  REDACTED_DPDP_MARKER,
  scrubApplicationAnswers,
} from "@/lib/privacy/dpdp";
import { assertNotImpersonating } from "@/lib/rbac/server";

describe("Milestone 6 — India DPDP Anonymization, Retention Purge & Impersonation Guards", () => {
  it("scrubs string/array/object PII from answers while keeping non-PII aggregates intact", () => {
    const scrubbed = scrubApplicationAnswers({
      resumeUrl: "https://example.com/resume.pdf",
      motivation: "I love building distributed systems",
      skills: ["Rust", "Go"],
      meta: { github: "https://github.com/student" },
      confidenceScale: 4,
      agreesToAttend: true,
      emptyNote: "",
    });

    expect(scrubbed).toEqual({
      resumeUrl: REDACTED_DPDP_MARKER,
      motivation: REDACTED_DPDP_MARKER,
      skills: [REDACTED_DPDP_MARKER],
      meta: { redacted: true },
      confidenceScale: 4,
      agreesToAttend: true,
      emptyNote: null,
    });
  });

  it("builds valid anonymized profile patch clearing PII and banning credential", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const patch = buildAnonymizedProfilePatch(
      "01950000-1111-7222-8333-444444444444",
      now,
    );

    expect(patch.srn).toBeNull();
    expect(patch.phone).toBeNull();
    expect(patch.avatarUrl).toBeNull();
    expect(patch.fullName).toBe("Deleted User");
    expect(patch.email).toBe("deleted+01950000@anonymized.local");
    expect(patch.isBanned).toBe(true);
    expect(patch.anonymizedAt).toBe(now);
  });

  it("enforces 6-month post-archive purge eligibility and rejected status checks", () => {
    const now = new Date("2027-07-01T00:00:00Z");

    expect(
      isDrivePurgeEligible(
        { status: "ARCHIVED", dpdpPurgeDueAt: new Date("2027-06-30T23:59:59Z") },
        now,
      ),
    ).toBe(true);

    expect(
      isDrivePurgeEligible(
        { status: "CLOSED", dpdpPurgeDueAt: new Date("2027-06-01T00:00:00Z") },
        now,
      ),
    ).toBe(false);

    expect(
      isDrivePurgeEligible(
        { status: "ARCHIVED", dpdpPurgeDueAt: new Date("2027-08-01T00:00:00Z") },
        now,
      ),
    ).toBe(false);

    expect(isRejectedPurgeableStatus("REJECTED")).toBe(true);
    expect(isRejectedPurgeableStatus("DECLINED")).toBe(true);
    expect(isRejectedPurgeableStatus("WITHDRAWN")).toBe(true);
    expect(isRejectedPurgeableStatus("ACCEPTED")).toBe(false);
    expect(isRejectedPurgeableStatus("OFFERED")).toBe(false);
  });

  it("hard-blocks DPDP export/deletion actions during Super-Admin impersonation", () => {
    const now = new Date();
    const impersonatedCtx: AuthContext = {
      realActorId: "00000000-0000-0000-0000-000000000001",
      effectiveUserId: "00000000-0000-0000-0000-000000000002",
      isImpersonating: true,
      impersonationMinutesLeft: 25,
      isSuperAdminEffective: false,
      profile: {
        id: "00000000-0000-0000-0000-000000000002",
        srn: "PES1UG24CS001",
        fullName: "Student",
        email: "student@example.com",
        phone: null,
        campus: "RR",
        branch: "CSE",
        semester: 4,
        avatarUrl: null,
        isSuperAdmin: false,
        isBanned: false,
        dpdpConsentAt: now,
        anonymizedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    };

    expect(() =>
      assertNotImpersonating(impersonatedCtx, "DPDP self-service export"),
    ).toThrow(/disabled while impersonating/i);
  });
});
