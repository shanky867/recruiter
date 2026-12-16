export interface EligibilityProfile {
  campus: string;
  branch: string;
  semester: number;
}

export interface PositionEligibilityRule {
  openToAll: boolean;
  allowedCampuses: string[];
  allowedBranches: string[];
  allowedSemesters: number[];
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

/**
 * Hard-block eligibility evaluation (`DEC-022`).
 * Empty `allowed*` arrays impose no restriction on that dimension.
 */
export function checkPositionEligibility(
  profile: EligibilityProfile,
  position: PositionEligibilityRule,
): EligibilityResult {
  if (position.openToAll) {
    return { eligible: true, reasons: [] };
  }

  const reasons: string[] = [];

  if (
    position.allowedCampuses.length > 0 &&
    !position.allowedCampuses.includes(profile.campus)
  ) {
    reasons.push(`Requires campus: ${position.allowedCampuses.join(" / ")}`);
  }

  if (
    position.allowedBranches.length > 0 &&
    !position.allowedBranches.includes(profile.branch)
  ) {
    reasons.push(`Requires branch: ${position.allowedBranches.join(", ")}`);
  }

  if (
    position.allowedSemesters.length > 0 &&
    !position.allowedSemesters.includes(profile.semester)
  ) {
    reasons.push(
      `Requires semester: ${position.allowedSemesters.slice().sort((a, b) => a - b).join(", ")}`,
    );
  }

  return { eligible: reasons.length === 0, reasons };
}

export interface ApplicationEditCheckInput {
  status: string;
  driveStatus: string;
  closesAt: Date | null;
  lateOverrideUntil: Date | null;
  currentRoundNumber: number;
  now?: Date;
}

/**
 * Application editability state machine (`DEC-023`):
 * Editable while `DRAFT` or (`SUBMITTED` in Round 1 and within drive deadline or active late override).
 */
export function canEditApplication(input: ApplicationEditCheckInput): {
  editable: boolean;
  reason?: string;
} {
  const now = input.now ?? new Date();

  if (
    input.status === "WITHDRAWN" ||
    input.status === "REJECTED" ||
    input.status === "ACCEPTED" ||
    input.status === "DECLINED" ||
    input.status === "OFFERED"
  ) {
    return {
      editable: false,
      reason: `Application is locked in ${input.status} state.`,
    };
  }

  if (input.currentRoundNumber > 1 || input.status === "SHORTLISTED") {
    return {
      editable: false,
      reason: "Locked after advancing past Round 1 screening.",
    };
  }

  const hasLateOverride =
    input.lateOverrideUntil !== null && input.lateOverrideUntil > now;

  if (input.driveStatus !== "OPEN" && !hasLateOverride) {
    return {
      editable: false,
      reason: "This recruitment drive is no longer accepting edits.",
    };
  }

  if (input.closesAt && input.closesAt <= now && !hasLateOverride) {
    return {
      editable: false,
      reason: "Application deadline has passed.",
    };
  }

  return { editable: true };
}
