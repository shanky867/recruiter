import crypto from "node:crypto";
import { dbAdmin } from "@/db";
import { auditLogs } from "@/db/schema";

export interface AuditLogInput {
  clubId?: string | null;
  actorUserId: string;
  impersonatedUserId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  diffJson?: Record<string, unknown>;
  ip?: string | null;
}

/** One-way SHA-256 IP hash (avoids storing raw student IPs while preserving correlation). */
export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  return crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);
}

/** Append an immutable record to `audit_logs` via `dbAdmin`. */
export async function appendAuditLog(entry: AuditLogInput): Promise<void> {
  await dbAdmin.insert(auditLogs).values({
    clubId: entry.clubId ?? null,
    actorUserId: entry.actorUserId,
    impersonatedUserId: entry.impersonatedUserId ?? null,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId ?? null,
    diffJson: entry.diffJson ?? {},
    ipHash: hashIp(entry.ip),
  });
}
