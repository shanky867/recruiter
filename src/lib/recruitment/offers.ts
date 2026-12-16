export type DualRoleOfferPolicy = "ALLOW_MULTIPLE" | "PICK_ONE";

export interface OfferApplicationSnapshot {
  id: string;
  status: string;
  offerExpiresAt: Date | null;
}

export interface OfferAcceptancePlanResult {
  ok: boolean;
  error?: string;
  siblingOfferIdsToAutoDecline: string[];
}

export function resolveOfferAcceptancePlan(input: {
  targetApp: OfferApplicationSnapshot;
  siblingDriveOffers: readonly OfferApplicationSnapshot[];
  dualRoleOfferPolicy: string;
  now: Date;
}): OfferAcceptancePlanResult {
  if (input.targetApp.status !== "OFFERED") {
    return {
      ok: false,
      error: `Cannot respond to application in status "${input.targetApp.status}".`,
      siblingOfferIdsToAutoDecline: [],
    };
  }

  if (
    input.targetApp.offerExpiresAt &&
    input.targetApp.offerExpiresAt.getTime() <= input.now.getTime()
  ) {
    return {
      ok: false,
      error: "This offer has expired.",
      siblingOfferIdsToAutoDecline: [],
    };
  }

  const siblingOfferIdsToAutoDecline =
    input.dualRoleOfferPolicy === "PICK_ONE"
      ? input.siblingDriveOffers
          .filter(
            (s) => s.id !== input.targetApp.id && s.status === "OFFERED",
          )
          .map((s) => s.id)
      : [];

  return {
    ok: true,
    siblingOfferIdsToAutoDecline,
  };
}

export function isBulkDecisionMutable(status: string): boolean {
  return (
    status !== "DRAFT" && status !== "WITHDRAWN" && status !== "ACCEPTED"
  );
}
