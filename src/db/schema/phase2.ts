import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { generateUuidV7 } from "@/lib/utils/uuidv7";
import { clubs, profiles } from "./core";

export const EVENT_TYPES = [
  "WORKSHOP",
  "HACKATHON",
  "SEMINAR",
  "COMPETITION",
  "MEETUP",
  "OTHER",
] as const;

export const FINANCE_CATEGORIES = [
  "SPONSORSHIP",
  "REGISTRATION_FEE",
  "COLLEGE_GRANT",
  "VENUE",
  "FOOD",
  "PRIZES",
  "MERCH",
  "EQUIPMENT",
  "SOFTWARE",
  "TRAVEL",
  "OTHER",
] as const;

export const events = pgTable(
  "events",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    eventType: text("event_type").notNull().default("WORKSHOP"),
    visibility: text("visibility").notNull().default("PUBLIC"),
    status: text("status").notNull().default("DRAFT"),
    mode: text("mode").notNull().default("OFFLINE"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    venue: text("venue"),
    meetingUrl: text("meeting_url"),
    capacity: integer("capacity"),
    budgetAllocatedPaise: integer("budget_allocated_paise").notNull().default(0),
    description: text("description"),
    postEventSummary: text("post_event_summary"),
    checkinSecret: text("checkin_secret").notNull(),
    approvedBy: uuid("approved_by").references(() => profiles.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("events_club_slug_unique_idx").on(t.clubId, t.slug),
    index("events_club_starts_idx").on(t.clubId, t.startsAt),
    check(
      "events_type_chk",
      sql`${t.eventType} in ('WORKSHOP', 'HACKATHON', 'SEMINAR', 'COMPETITION', 'MEETUP', 'OTHER')`,
    ),
    check(
      "events_visibility_chk",
      sql`${t.visibility} in ('PUBLIC', 'INTERNAL')`,
    ),
    check(
      "events_status_chk",
      sql`${t.status} in ('DRAFT', 'PENDING_APPROVAL', 'PUBLISHED', 'COMPLETED', 'CANCELLED')`,
    ),
    check("events_mode_chk", sql`${t.mode} in ('ONLINE', 'OFFLINE', 'HYBRID')`),
    check("events_time_chk", sql`${t.endsAt} > ${t.startsAt}`),
    check(
      "events_budget_chk",
      sql`${t.budgetAllocatedPaise} >= 0`,
    ),
  ],
);

export const eventRegistrations = pgTable(
  "event_registrations",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id),
    status: text("status").notNull().default("REGISTERED"),
    answersJson: jsonb("answers_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    checkinToken: text("checkin_token").notNull(),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    checkedInBy: uuid("checked_in_by").references(() => profiles.id),
    certificateIssuedAt: timestamp("certificate_issued_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("event_registrations_event_user_unique_idx").on(
      t.eventId,
      t.userId,
    ),
    index("event_registrations_user_idx").on(t.userId, t.status),
    check(
      "event_registrations_status_chk",
      sql`${t.status} in ('REGISTERED', 'WAITLISTED', 'CANCELLED', 'ATTENDED')`,
    ),
  ],
);

export const eventTasks = pgTable(
  "event_tasks",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    assigneeUserId: uuid("assignee_user_id").references(() => profiles.id),
    dueAt: timestamp("due_at", { withTimezone: true }),
    isCompleted: boolean("is_completed").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("event_tasks_event_idx").on(t.eventId, t.isCompleted)],
);

export const memberContributions = pgTable(
  "member_contributions",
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
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    kind: text("kind").notNull(),
    points: smallint("points").notNull().default(5),
    note: text("note").notNull(),
    recordedBy: uuid("recorded_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("member_contributions_club_user_idx").on(t.clubId, t.userId),
    check(
      "member_contributions_kind_chk",
      sql`${t.kind} in ('EVENT_ATTENDANCE', 'TASK_COMPLETED', 'CONTRIBUTION_LOG')`,
    ),
    check("member_contributions_points_chk", sql`${t.points} >= 0`),
  ],
);

export const clubFinanceSettings = pgTable(
  "club_finance_settings",
  {
    clubId: uuid("club_id")
      .primaryKey()
      .references(() => clubs.id, { onDelete: "cascade" }),
    approvalThresholdPaise: integer("approval_threshold_paise")
      .notNull()
      .default(500000),
    openingBalancePaise: integer("opening_balance_paise").notNull().default(0),
    updatedBy: uuid("updated_by").references(() => profiles.id),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "club_finance_threshold_chk",
      sql`${t.approvalThresholdPaise} >= 0`,
    ),
  ],
);

export const financeLedgerEntries = pgTable(
  "finance_ledger_entries",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    entryType: text("entry_type").notNull(),
    category: text("category").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    description: text("description").notNull(),
    receiptUrl: text("receipt_url"),
    entryDate: timestamp("entry_date", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("PENDING_APPROVAL"),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => profiles.id),
    approvedBy: uuid("approved_by").references(() => profiles.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    reimbursedAt: timestamp("reimbursed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("finance_ledger_club_date_idx").on(t.clubId, t.entryDate),
    index("finance_ledger_event_idx").on(t.eventId),
    check(
      "finance_ledger_type_chk",
      sql`${t.entryType} in ('INCOME', 'EXPENSE', 'REIMBURSEMENT')`,
    ),
    check("finance_ledger_amount_chk", sql`${t.amountPaise} > 0`),
    check(
      "finance_ledger_status_chk",
      sql`${t.status} in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REIMBURSED')`,
    ),
  ],
);
