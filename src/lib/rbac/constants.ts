export const PERMISSIONS = [
  "club.ownership.transfer",
  "club.settings.edit",
  "club.announcements.manage",
  "club.roles.manage",
  "club.members.manage",
  "club.directory.view",
  "drive.manage",
  "question_bank.manage",
  "applicant.view",
  "applicant.export",
  "interview.schedule.all",
  "interview.schedule.assigned",
  "interview.evaluate",
  "decision.finalize",
  "audit.view",
  // Phase 2 reserved keys
  "event.manage",
  "finance.view",
  "finance.manage",
  "finance.approve",
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number];

export interface PermissionDetail {
  label: string;
  description: string;
}

/** Plain-English descriptions so non-technical clubs immediately know what each toggle does. */
export const PERMISSION_DETAILS: Record<PermissionKey, PermissionDetail> = {
  "club.ownership.transfer": {
    label: "Transfer Club Ownership",
    description: "Hand over top Co-Head leadership to another member.",
  },
  "club.settings.edit": {
    label: "Edit Club Page & Design",
    description: "Change the club bio, logo, banner, links, colors, and custom theme.",
  },
  "club.announcements.manage": {
    label: "Post Announcements",
    description: "Publish and remove updates for the public or club members.",
  },
  "club.roles.manage": {
    label: "Manage Roles & Permissions",
    description: "Create custom roles and adjust what lower-ranked roles can do.",
  },
  "club.members.manage": {
    label: "Manage Members",
    description: "Add, remove, or update member statuses, domains, and roles.",
  },
  "club.directory.view": {
    label: "View Member Directory",
    description: "See the list of current club members and their roles.",
  },
  "drive.manage": {
    label: "Run Recruitment Drives",
    description: "Create recruitment drives, build application forms, and set up rounds.",
  },
  "question_bank.manage": {
    label: "Manage Interview Questions",
    description: "Write and edit the private question bank and answer keys.",
  },
  "applicant.view": {
    label: "View Applicants",
    description: "Read student applications and track them through recruitment rounds.",
  },
  "applicant.export": {
    label: "Download Applicant Lists",
    description: "Export applicant details, emails, and phone numbers as a CSV spreadsheet.",
  },
  "interview.schedule.all": {
    label: "Schedule Any Interview",
    description: "Create, assign, and reschedule interview slots for all candidates.",
  },
  "interview.schedule.assigned": {
    label: "Schedule Own Interviews",
    description: "Set or move interview slots only for candidates assigned to them.",
  },
  "interview.evaluate": {
    label: "Conduct & Score Interviews",
    description: "Draw randomized question sets, take notes, and submit scores.",
  },
  "decision.finalize": {
    label: "Make Final Selection Decisions",
    description: "Shortlist, waitlist, reject candidates, and send membership offers.",
  },
  "audit.view": {
    label: "View Activity Log",
    description: "Inspect the permanent history of changes, exports, and actions.",
  },
  "event.manage": {
    label: "Manage Events",
    description: "Create events, handle registrations, checklists, QR check-in, and certificates.",
  },
  "finance.view": {
    label: "View Finance Ledger",
    description: "Read club income, expenses, budgets, and monthly summaries.",
  },
  "finance.manage": {
    label: "Record Income & Expenses",
    description: "Log transactions, upload receipt links, and submit reimbursement requests.",
  },
  "finance.approve": {
    label: "Approve Expenses",
    description: "Approve or reject spending requests and update approval thresholds.",
  },
};

export interface PresetRoleDefinition {
  slug: string;
  name: string;
  rank: number;
  isSystem: boolean;
  phase2Only?: boolean;
  permissions: readonly PermissionKey[];
}

/**
 * 8 club-scoped preset roles seeded into `club_roles` on club creation
 * (the 9th role in docs/02-RBAC-MATRIX.md is Applicant/Guest at rank 0 with no membership row).
 */
export const PRESET_CLUB_ROLES: readonly PresetRoleDefinition[] = [
  {
    slug: "head",
    name: "Head / Co-Head",
    rank: 100,
    isSystem: true,
    permissions: [
      "club.ownership.transfer",
      "club.settings.edit",
      "club.announcements.manage",
      "club.roles.manage",
      "club.members.manage",
      "club.directory.view",
      "drive.manage",
      "question_bank.manage",
      "applicant.view",
      "applicant.export",
      "interview.schedule.all",
      "interview.schedule.assigned",
      "interview.evaluate",
      "decision.finalize",
      "audit.view",
      "event.manage",
      "finance.view",
      "finance.manage",
      "finance.approve",
    ],
  },
  {
    slug: "vice-head",
    name: "Vice-Head",
    rank: 80,
    isSystem: true,
    permissions: [
      "club.settings.edit",
      "club.announcements.manage",
      "club.roles.manage",
      "club.members.manage",
      "club.directory.view",
      "drive.manage",
      "question_bank.manage",
      "applicant.view",
      "applicant.export",
      "interview.schedule.all",
      "interview.schedule.assigned",
      "interview.evaluate",
      "decision.finalize",
      "audit.view",
      "event.manage",
      "finance.view",
    ],
  },
  {
    slug: "domain-lead",
    name: "Domain Lead",
    rank: 60,
    isSystem: true,
    permissions: [
      "club.announcements.manage",
      "club.directory.view",
      "drive.manage",
      "question_bank.manage",
      "applicant.view",
      "applicant.export",
      "interview.schedule.all",
      "interview.schedule.assigned",
      "interview.evaluate",
      "decision.finalize",
      "event.manage",
    ],
  },
  {
    slug: "event-manager",
    name: "Event Manager",
    rank: 50,
    isSystem: true,
    phase2Only: true,
    permissions: [
      "club.announcements.manage",
      "club.directory.view",
      "event.manage",
    ],
  },
  {
    slug: "treasurer",
    name: "Treasurer",
    rank: 50,
    isSystem: true,
    phase2Only: true,
    permissions: [
      "club.directory.view",
      "finance.view",
      "finance.manage",
      "finance.approve",
    ],
  },
  {
    slug: "interviewer",
    name: "Recruiter / Interviewer",
    rank: 40,
    isSystem: true,
    permissions: [
      "club.directory.view",
      "applicant.view",
      "interview.schedule.assigned",
      "interview.evaluate",
    ],
  },
  {
    slug: "core-member",
    name: "Core Member",
    rank: 30,
    isSystem: true,
    permissions: ["club.directory.view"],
  },
  {
    slug: "member",
    name: "Member",
    rank: 20,
    isSystem: true,
    permissions: ["club.directory.view"],
  },
] as const;

export interface RoleAssignmentInput {
  rank: number;
  scopeDomainId: string | null;
  permissions: readonly PermissionKey[];
}

export interface EffectiveClubAccess {
  maxRank: number;
  clubWidePermissions: Set<PermissionKey>;
  domainPermissions: Map<string, Set<PermissionKey>>;
}

/**
 * Compute additive union of permissions and max rank across all active role assignments
 * held by a member within one club (`DEC-017`, `DEC-018`).
 */
export function resolveEffectivePermissions(
  assignments: readonly RoleAssignmentInput[],
): EffectiveClubAccess {
  let maxRank = 0;
  const clubWidePermissions = new Set<PermissionKey>();
  const domainPermissions = new Map<string, Set<PermissionKey>>();

  for (const assignment of assignments) {
    if (assignment.rank > maxRank) {
      maxRank = assignment.rank;
    }

    if (assignment.scopeDomainId === null) {
      for (const perm of assignment.permissions) {
        clubWidePermissions.add(perm);
      }
    } else {
      let domainSet = domainPermissions.get(assignment.scopeDomainId);
      if (!domainSet) {
        domainSet = new Set<PermissionKey>();
        domainPermissions.set(assignment.scopeDomainId, domainSet);
      }
      for (const perm of assignment.permissions) {
        domainSet.add(perm);
      }
    }
  }

  return { maxRank, clubWidePermissions, domainPermissions };
}

/** Check whether resolved club access grants `permission` globally or for `domainId`. */
export function hasEffectivePermission(
  access: EffectiveClubAccess,
  permission: PermissionKey,
  domainId?: string | null,
): boolean {
  if (access.clubWidePermissions.has(permission)) {
    return true;
  }
  if (domainId) {
    return access.domainPermissions.get(domainId)?.has(permission) ?? false;
  }
  return false;
}

/** Check whether resolved club access grants `permission` club-wide or in at least one domain. */
export function hasPermissionAnywhere(
  access: EffectiveClubAccess,
  permission: PermissionKey,
): boolean {
  if (access.clubWidePermissions.has(permission)) {
    return true;
  }
  for (const domainSet of access.domainPermissions.values()) {
    if (domainSet.has(permission)) return true;
  }
  return false;
}

/** Anti-escalation check: actor can only manage roles strictly below their maxRank. */
export function canManageRoleRank(actorMaxRank: number, targetRank: number): boolean {
  return targetRank < actorMaxRank;
}

export function validateCustomRolePermissions(input: {
  actorMaxRank: number;
  actorClubWidePermissions: ReadonlySet<PermissionKey>;
  targetRank: number;
  requestedPermissions: readonly PermissionKey[];
}): { ok: boolean; error?: string } {
  if (!Number.isInteger(input.targetRank) || input.targetRank < 1 || input.targetRank > 99) {
    return { ok: false, error: "Custom role rank must be between 1 and 99." };
  }
  if (!canManageRoleRank(input.actorMaxRank, input.targetRank)) {
    return {
      ok: false,
      error: `Role rank must be strictly below your own rank (${input.actorMaxRank}).`,
    };
  }
  if (input.requestedPermissions.includes("club.ownership.transfer")) {
    return {
      ok: false,
      error: "club.ownership.transfer is reserved strictly for rank-100 Co-Heads.",
    };
  }
  if (input.actorMaxRank < 100) {
    for (const perm of input.requestedPermissions) {
      if (!input.actorClubWidePermissions.has(perm)) {
        return {
          ok: false,
          error: `Privilege escalation blocked: you do not hold global permission "${perm}".`,
        };
      }
    }
  }
  return { ok: true };
}
