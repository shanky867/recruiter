export const REDACTED_DPDP_MARKER = "[REDACTED_DPDP]";

const PURGEABLE_REJECTED_STATUSES = new Set([
  "DRAFT",
  "REJECTED",
  "DECLINED",
  "WITHDRAWN",
  "WAITLISTED",
]);

/**
 * Scrub PII strings, arrays, and nested objects from application form answers
 * while keeping the row and structural keys intact for historical funnel counts.
 */
export function scrubApplicationAnswers(
  answersJson: Record<string, unknown>,
): Record<string, unknown> {
  const scrubbed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(answersJson)) {
    if (value === null || value === undefined || value === "") {
      scrubbed[key] = null;
    } else if (typeof value === "string") {
      scrubbed[key] = REDACTED_DPDP_MARKER;
    } else if (Array.isArray(value)) {
      scrubbed[key] = value.length > 0 ? [REDACTED_DPDP_MARKER] : [];
    } else if (typeof value === "object") {
      scrubbed[key] = { redacted: true };
    } else {
      // Numbers and booleans (e.g. linear scales, non-PII toggles) remain safe aggregates
      scrubbed[key] = value;
    }
  }
  return scrubbed;
}

export function buildAnonymizedProfilePatch(userId: string, now: Date) {
  return {
    srn: null,
    fullName: "Deleted User",
    email: `deleted+${userId.slice(0, 8)}@anonymized.local`,
    phone: null,
    avatarUrl: null,
    isBanned: true,
    anonymizedAt: now,
    updatedAt: now,
  };
}

export function isDrivePurgeEligible(
  drive: { status: string; dpdpPurgeDueAt: Date | null },
  now: Date,
): boolean {
  return (
    drive.status === "ARCHIVED" &&
    drive.dpdpPurgeDueAt !== null &&
    drive.dpdpPurgeDueAt.getTime() <= now.getTime()
  );
}

export function isRejectedPurgeableStatus(status: string): boolean {
  return PURGEABLE_REJECTED_STATUSES.has(status);
}
