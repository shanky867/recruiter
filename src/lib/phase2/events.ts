export function formatCheckinPayload(
  registrationId: string,
  code: string,
): string {
  return `EVENT:${registrationId}:${code.toUpperCase()}`;
}

export interface ParsedCheckinPayload {
  registrationId: string;
  code: string | null;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseCheckinPayload(raw: string): ParsedCheckinPayload | null {
  const clean = raw.trim();
  if (clean.startsWith("EVENT:")) {
    const parts = clean.split(":");
    if (parts.length === 3 && UUID_RE.test(parts[1]) && parts[2].length >= 6) {
      return { registrationId: parts[1], code: parts[2].toUpperCase() };
    }
    return null;
  }
  if (UUID_RE.test(clean)) {
    return { registrationId: clean, code: null };
  }
  return null;
}

export function canRegisterForEvent(input: {
  status: string;
  visibility: string;
  isClubMember: boolean;
  capacity: number | null;
  registeredCount: number;
  endsAt: Date;
  now: Date;
}): {
  ok: boolean;
  error?: string;
  assignedStatus?: "REGISTERED" | "WAITLISTED";
} {
  if (input.status !== "PUBLISHED") {
    return { ok: false, error: "Registrations are not open for this event." };
  }
  if (input.endsAt.getTime() <= input.now.getTime()) {
    return { ok: false, error: "This event has already ended." };
  }
  if (input.visibility === "INTERNAL" && !input.isClubMember) {
    return {
      ok: false,
      error: "This internal event is restricted to active club members.",
    };
  }
  if (input.capacity !== null && input.registeredCount >= input.capacity) {
    return { ok: true, assignedStatus: "WAITLISTED" };
  }
  return { ok: true, assignedStatus: "REGISTERED" };
}
