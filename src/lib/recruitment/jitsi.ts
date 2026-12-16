export const JITSI_MODERATOR_HINT =
  "Note: Jitsi public rooms grant moderator rights to whoever joins first. Wait in the room or remind the candidate not to claim moderator before the panel arrives.";

export function generateJitsiRoomUrl(clubSlug: string): string {
  const safeSlug =
    clubSlug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "pesu-club";
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  const entropy = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `https://meet.jit.si/pesu-${safeSlug}-${entropy}`;
}

export function parseSlotConflictError(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const record = err as Record<string, unknown>;
  const cause =
    record.cause && typeof record.cause === "object"
      ? (record.cause as Record<string, unknown>)
      : null;

  const code = String(record.code ?? cause?.code ?? "");
  const constraint = String(record.constraint ?? cause?.constraint ?? "");
  const message = String(record.message ?? cause?.message ?? "");

  if (
    code === "23P01" ||
    message.includes("interview_slots_no_interviewer_overlap") ||
    message.includes("interview_slots_no_applicant_overlap") ||
    constraint.includes("interview_slots_no_")
  ) {
    if (
      constraint.includes("interviewer") ||
      message.includes("interview_slots_no_interviewer_overlap")
    ) {
      return "Interviewer already has an overlapping scheduled interview in this time window.";
    }
    if (
      constraint.includes("applicant") ||
      message.includes("interview_slots_no_applicant_overlap")
    ) {
      return "Candidate already has an overlapping scheduled interview in this time window.";
    }
    return "Time slot overlaps with an existing scheduled interview.";
  }

  return null;
}
