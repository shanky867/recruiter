import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { generateUuidV7 } from "@/lib/utils/uuidv7";
import { clubDomains, clubs, profiles } from "./core";

export const clubRoles = pgTable(
  "club_roles",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    rank: smallint("rank").notNull(),
    isSystem: boolean("is_system").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("club_roles_club_slug_unique_idx").on(t.clubId, t.slug),
    index("club_roles_club_id_idx").on(t.clubId),
    check("club_roles_rank_chk", sql`${t.rank} between 1 and 100`),
  ],
);

export const clubRolePermissions = pgTable(
  "club_role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => clubRoles.id, { onDelete: "cascade" }),
    permissionKey: text("permission_key").notNull(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionKey] })],
);

export const clubMembers = pgTable(
  "club_members",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id),
    primaryDomainId: uuid("primary_domain_id").references(() => clubDomains.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("ACTIVE"),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("club_members_club_user_unique_idx").on(t.clubId, t.userId),
    index("club_members_active_lookup_idx")
      .on(t.userId, t.clubId)
      .where(sql`${t.status} = 'ACTIVE'`),
    index("club_members_club_status_idx").on(t.clubId, t.status),
    check(
      "club_members_status_chk",
      sql`${t.status} in ('ACTIVE', 'INACTIVE', 'ALUMNI', 'REMOVED')`,
    ),
  ],
);

export const memberRoleAssignments = pgTable(
  "member_role_assignments",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubMemberId: uuid("club_member_id")
      .notNull()
      .references(() => clubMembers.id, { onDelete: "cascade" }),
    clubRoleId: uuid("club_role_id")
      .notNull()
      .references(() => clubRoles.id, { onDelete: "cascade" }),
    scopeDomainId: uuid("scope_domain_id").references(() => clubDomains.id, {
      onDelete: "cascade",
    }),
    assignedBy: uuid("assigned_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("member_role_assignments_unique_scope_idx").on(
      t.clubMemberId,
      t.clubRoleId,
      sql`coalesce(${t.scopeDomainId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
    index("member_role_assignments_member_idx").on(
      t.clubMemberId,
      t.clubRoleId,
      t.scopeDomainId,
    ),
  ],
);
