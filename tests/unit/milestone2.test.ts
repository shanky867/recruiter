import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import {
  AuthorizationError,
  assertNotImpersonating,
  assertSuperAdmin,
} from "@/lib/rbac/server";
import { PERMISSION_DETAILS, PERMISSIONS } from "@/lib/rbac/constants";
import {
  buildClubThemeAiPrompt,
  parseAndSanitizeClubThemeCss,
  SAMPLE_CLUB_THEME_CSS,
} from "@/lib/security/club-theme";
import {
  clubSlugSchema,
  isValidClubDeleteConfirmation,
  wizardPayloadSchema,
} from "@/lib/security/club-validators";
import {
  detectImageMimeFromMagicBytes,
  validateClubMediaBuffer,
} from "@/lib/security/media";

function makeCtx(overrides?: Partial<AuthContext>): AuthContext {
  return {
    realActorId: "01941234-5678-7abc-8def-123456789001",
    effectiveUserId: "01941234-5678-7abc-8def-123456789001",
    isImpersonating: false,
    isSuperAdminEffective: false,
    impersonationMinutesLeft: null,
    profile: {
      id: "01941234-5678-7abc-8def-123456789001",
      srn: "PES1UG24CS001",
      fullName: "Test User",
      email: "test@example.com",
      phone: null,
      campus: "RR",
      branch: "CSE",
      semester: 4,
      avatarUrl: null,
      isSuperAdmin: false,
      isBanned: false,
      dpdpConsentAt: new Date(),
      anonymizedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    ...overrides,
  };
}

describe("Club media magic-byte & size validation", () => {
  it("accepts valid WebP, PNG, and JPEG buffers within size caps", () => {
    const webp = new Uint8Array(64);
    webp.set([0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
    expect(detectImageMimeFromMagicBytes(webp)).toBe("image/webp");
    expect(validateClubMediaBuffer(webp, "logo")).toEqual({
      ok: true,
      mime: "image/webp",
    });

    const png = new Uint8Array(32);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(detectImageMimeFromMagicBytes(png)).toBe("image/png");

    const jpg = new Uint8Array(32);
    jpg.set([0xff, 0xd8, 0xff, 0xe0]);
    expect(detectImageMimeFromMagicBytes(jpg)).toBe("image/jpeg");
  });

  it("rejects spoofed HTML/text payloads and oversized logos/banners", () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect(detectImageMimeFromMagicBytes(html)).toBeNull();
    expect(validateClubMediaBuffer(html, "logo").ok).toBe(false);

    const oversizedLogo = new Uint8Array(500 * 1024 + 1);
    oversizedLogo.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(validateClubMediaBuffer(oversizedLogo, "logo").ok).toBe(false);
    expect(validateClubMediaBuffer(oversizedLogo, "banner").ok).toBe(true);
  });
});

describe("Super-Admin & Impersonation guardrails", () => {
  it("blocks Super-Admin actions when impersonating even if real actor is Super-Admin", () => {
    const impersonatingCtx = makeCtx({
      isImpersonating: true,
      isSuperAdminEffective: false,
      effectiveUserId: "01941234-5678-7abc-8def-123456789099",
    });

    expect(() => assertSuperAdmin(impersonatingCtx)).toThrow(AuthorizationError);
    expect(() =>
      assertNotImpersonating(impersonatingCtx, "Ownership transfer"),
    ).toThrow("Ownership transfer is disabled while impersonating a user.");
  });

  it("allows Super-Admin and sensitive actions when not impersonating", () => {
    const adminCtx = makeCtx({ isSuperAdminEffective: true });
    expect(() => assertSuperAdmin(adminCtx)).not.toThrow();
    expect(() =>
      assertNotImpersonating(adminCtx, "Ownership transfer"),
    ).not.toThrow();
  });
});

describe("Club slug & 5-step wizard validation", () => {
  it("enforces clean lowercase slugs", () => {
    expect(clubSlugSchema.parse("  ACM-PESU ")).toBe("acm-pesu");
    expect(clubSlugSchema.safeParse("acm_pesu!").success).toBe(false);
  });

  it("rejects non-https social links and invalid accent colors", () => {
    const base = {
      clubId: "01941234-5678-7abc-8def-123456789010",
      name: "ACM PESU",
      category: "Technical",
      campus: "RR",
      tagline: "Systems & AI",
      description: "Desc",
      vision: "Vision",
      accentColor: "#2563EB",
      socialLinks: {
        website: "https://acm.pes.edu",
        instagram: "",
        github: "https://github.com/acmpesu",
        linkedin: "",
      },
      newDomains: [{ name: "Cloud", description: "" }],
    };

    expect(wizardPayloadSchema.safeParse(base).success).toBe(true);

    expect(
      wizardPayloadSchema.safeParse({
        ...base,
        socialLinks: { ...base.socialLinks, website: "http://insecure.com" },
      }).success,
    ).toBe(false);

    expect(
      wizardPayloadSchema.safeParse({ ...base, accentColor: "red" }).success,
    ).toBe(false);
  });

  it("validates club deletion slug confirmation strictly", () => {
    expect(isValidClubDeleteConfirmation("acm-pesu", "acm-pesu")).toBe(true);
    expect(isValidClubDeleteConfirmation("acm-pesu", "  ACM-PESU  ")).toBe(true);
    expect(isValidClubDeleteConfirmation("acm-pesu", "ieee-ec")).toBe(false);
    expect(isValidClubDeleteConfirmation("acm-pesu", "")).toBe(false);
    expect(isValidClubDeleteConfirmation("", "")).toBe(false);
  });

  it("provides plain-English details for every permission key", () => {
    for (const key of PERMISSIONS) {
      expect(PERMISSION_DETAILS[key].label.length).toBeGreaterThan(3);
      expect(PERMISSION_DETAILS[key].description.length).toBeGreaterThan(10);
    }
  });

  it("sanitizes custom club theme CSS and rejects unsafe constructs", () => {
    const sample = parseAndSanitizeClubThemeCss(SAMPLE_CLUB_THEME_CSS);
    expect(sample.ok).toBe(true);
    expect(sample.lightVars["--club-accent"]).toBe("#18181b");
    expect(sample.darkVars["--club-bg"]).toBe("#09090b");
    expect(sample.sanitizedCss).toContain(".club-theme-scope");
    expect(sample.sanitizedCss).toContain(".dark .club-theme-scope");

    expect(
      parseAndSanitizeClubThemeCss("@import url('https://evil.com/x.css');").ok,
    ).toBe(false);
    expect(
      parseAndSanitizeClubThemeCss(".club-theme-scope { --club-bg: url(https://evil.com); }").ok,
    ).toBe(false);
    expect(
      parseAndSanitizeClubThemeCss(".club-theme-scope { --club-bg: #fff; } </style><script>alert(1)</script>").ok,
    ).toBe(false);

    // Strips non-allowlisted selectors/properties silently
    const filtered = parseAndSanitizeClubThemeCss(
      "body { display: none; --club-radius: 20px; }",
    );
    expect(filtered.ok).toBe(true);
    expect(filtered.sanitizedCss).not.toContain("display: none");
    expect(filtered.sanitizedCss).not.toContain("body");
    expect(filtered.lightVars["--club-radius"]).toBe("20px");

    const prompt = buildClubThemeAiPrompt({
      name: "Test Club",
      category: "Cultural",
      campus: "RR",
    });
    expect(prompt).toContain("Test Club");
    expect(prompt).toContain(".club-theme-scope");
  });
});
