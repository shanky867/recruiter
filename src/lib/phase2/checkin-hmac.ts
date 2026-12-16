import { createHmac, timingSafeEqual } from "node:crypto";

export function computeEventCheckinCode(
  eventId: string,
  registrationId: string,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(`${eventId}:${registrationId}`)
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();
}

export function verifyEventCheckinCode(
  eventId: string,
  registrationId: string,
  secret: string,
  candidateCode: string,
): boolean {
  const expected = computeEventCheckinCode(eventId, registrationId, secret);
  const actual = candidateCode.trim().toUpperCase();
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
}
