import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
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
import { clubRoles } from "./rbac";

export interface QuestionRecipe {
  easy: number;
  medium: number;
  hard: number;
  tags?: string[];
}

export interface DrawnQuestionSnapshotItem {
  questionId: string;
  prompt: string;
  referenceAnswer: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  tags: string[];
}

export const recruitmentDrives = pgTable(
  "recruitment_drives",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    status: text("status").notNull().default("DRAFT"),
    opensAt: timestamp("opens_at", { withTimezone: true }),
    closesAt: timestamp("closes_at", { withTimezone: true }),
    maxRolesPerApplicant: smallint("max_roles_per_applicant")
      .notNull()
      .default(2),
    dualRoleOfferPolicy: text("dual_role_offer_policy")
      .notNull()
      .default("PICK_ONE"),
    anonymousR1: boolean("anonymous_r1").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    dpdpPurgeDueAt: timestamp("dpdp_purge_due_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("recruitment_drives_club_slug_unique_idx").on(t.clubId, t.slug),
    index("recruitment_drives_club_status_idx").on(t.clubId, t.status),
    check(
      "recruitment_drives_status_chk",
      sql`${t.status} in ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED')`,
    ),
    check(
      "recruitment_drives_max_roles_chk",
      sql`${t.maxRolesPerApplicant} >= 1`,
    ),
    check(
      "recruitment_drives_offer_policy_chk",
      sql`${t.dualRoleOfferPolicy} in ('ALLOW_MULTIPLE', 'PICK_ONE')`,
    ),
  ],
);

export const drivePositions = pgTable(
  "drive_positions",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    driveId: uuid("drive_id")
      .notNull()
      .references(() => recruitmentDrives.id, { onDelete: "cascade" }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    domainId: uuid("domain_id")
      .notNull()
      .references(() => clubDomains.id),
    title: text("title").notNull(),
    description: text("description"),
    seats: smallint("seats").notNull(),
    targetRoleId: uuid("target_role_id")
      .notNull()
      .references(() => clubRoles.id),
    openToAll: boolean("open_to_all").notNull().default(false),
    allowedCampuses: text("allowed_campuses").array().notNull().default([]),
    allowedBranches: text("allowed_branches").array().notNull().default([]),
    allowedSemesters: smallint("allowed_semesters").array().notNull().default([]),
    sortOrder: smallint("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("drive_positions_drive_idx").on(t.driveId, t.sortOrder),
    index("drive_positions_club_domain_idx").on(t.clubId, t.domainId),
    check("drive_positions_seats_chk", sql`${t.seats} >= 1`),
  ],
);

export const driveRounds = pgTable(
  "drive_rounds",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    driveId: uuid("drive_id")
      .notNull()
      .references(() => recruitmentDrives.id, { onDelete: "cascade" }),
    positionId: uuid("position_id")
      .notNull()
      .references(() => drivePositions.id, { onDelete: "cascade" }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    roundNumber: smallint("round_number").notNull(),
    name: text("name").notNull(),
    mode: text("mode").notNull(),
    defaultVenue: text("default_venue"),
    defaultMeetingUrl: text("default_meeting_url"),
    questionRecipeJson: jsonb("question_recipe_json").$type<QuestionRecipe>(),
    quizDurationMinutes: smallint("quiz_duration_minutes"),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("drive_rounds_pos_round_unique_idx").on(
      t.positionId,
      t.roundNumber,
    ),
    index("drive_rounds_club_drive_idx").on(t.clubId, t.driveId),
    check("drive_rounds_number_chk", sql`${t.roundNumber} >= 1`),
    check(
      "drive_rounds_mode_chk",
      sql`${t.mode} in ('ASYNC_FORM', 'ONLINE', 'OFFLINE')`,
    ),
  ],
);

export const roundEvaluators = pgTable(
  "round_evaluators",
  {
    roundId: uuid("round_id")
      .notNull()
      .references(() => driveRounds.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    assignedBy: uuid("assigned_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.roundId, t.userId] }),
    index("round_evaluators_user_idx").on(t.userId, t.clubId),
  ],
);

export const applications = pgTable(
  "applications",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    driveId: uuid("drive_id")
      .notNull()
      .references(() => recruitmentDrives.id, { onDelete: "cascade" }),
    positionId: uuid("position_id")
      .notNull()
      .references(() => drivePositions.id, { onDelete: "cascade" }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    applicantUserId: uuid("applicant_user_id")
      .notNull()
      .references(() => profiles.id),
    status: text("status").notNull().default("DRAFT"),
    currentRoundId: uuid("current_round_id").references(() => driveRounds.id, {
      onDelete: "set null",
    }),
    answersJson: jsonb("answers_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    lateOverrideUntil: timestamp("late_override_until", { withTimezone: true }),
    lateOverrideBy: uuid("late_override_by").references(() => profiles.id),
    offerExpiresAt: timestamp("offer_expires_at", { withTimezone: true }),
    manualTiebreakRank: smallint("manual_tiebreak_rank"),
    dpdpConsentAt: timestamp("dpdp_consent_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("applications_position_applicant_unique_idx").on(
      t.positionId,
      t.applicantUserId,
    ),
    index("applications_active_coi_idx")
      .on(t.driveId, t.applicantUserId)
      .where(sql`${t.status} <> 'WITHDRAWN'`),
    index("applications_pipeline_idx").on(t.positionId, t.status, t.submittedAt),
    index("applications_applicant_idx").on(t.applicantUserId, t.status),
    check(
      "applications_status_chk",
      sql`${t.status} in ('DRAFT', 'SUBMITTED', 'SHORTLISTED', 'WAITLISTED', 'OFFERED', 'ACCEPTED', 'DECLINED', 'REJECTED', 'WITHDRAWN')`,
    ),
  ],
);

export const questionBankItems = pgTable(
  "question_bank_items",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    domainId: uuid("domain_id")
      .notNull()
      .references(() => clubDomains.id, { onDelete: "cascade" }),
    positionHint: text("position_hint"),
    prompt: text("prompt").notNull(),
    referenceAnswer: text("reference_answer").notNull(),
    difficulty: text("difficulty").notNull(),
    tags: text("tags").array().notNull().default([]),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("question_bank_draw_idx")
      .on(t.clubId, t.domainId, t.difficulty)
      .where(sql`${t.isActive} = true`),
    index("question_bank_tags_gin_idx").using("gin", t.tags),
    check(
      "question_bank_difficulty_chk",
      sql`${t.difficulty} in ('EASY', 'MEDIUM', 'HARD')`,
    ),
  ],
);

export const drawnQuestionSets = pgTable(
  "drawn_question_sets",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    roundId: uuid("round_id")
      .notNull()
      .references(() => driveRounds.id, { onDelete: "cascade" }),
    drawVersion: smallint("draw_version").notNull().default(1),
    seed: text("seed").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    shortageWarning: text("shortage_warning"),
    questionsSnapshotJson: jsonb("questions_snapshot_json")
      .$type<DrawnQuestionSnapshotItem[]>()
      .notNull(),
    drawnBy: uuid("drawn_by").references(() => profiles.id),
    regenerateReason: text("regenerate_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("drawn_question_sets_version_unique_idx").on(
      t.applicationId,
      t.roundId,
      t.drawVersion,
    ),
    uniqueIndex("drawn_question_sets_active_idx")
      .on(t.applicationId, t.roundId)
      .where(sql`${t.isActive} = true`),
    index("drawn_question_sets_club_idx").on(t.clubId, t.roundId),
  ],
);

export const interviewSlots = pgTable(
  "interview_slots",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    roundId: uuid("round_id")
      .notNull()
      .references(() => driveRounds.id, { onDelete: "cascade" }),
    applicantUserId: uuid("applicant_user_id")
      .notNull()
      .references(() => profiles.id),
    interviewerUserId: uuid("interviewer_user_id")
      .notNull()
      .references(() => profiles.id),
    mode: text("mode").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    venueRoom: text("venue_room"),
    meetingUrl: text("meeting_url"),
    isJitsi: boolean("is_jitsi").notNull().default(false),
    status: text("status").notNull().default("SCHEDULED"),
    rescheduleReason: text("reschedule_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("interview_slots_interviewer_idx").on(t.interviewerUserId, t.startsAt),
    index("interview_slots_applicant_idx").on(t.applicantUserId, t.startsAt),
    index("interview_slots_app_round_idx").on(t.applicationId, t.roundId),
    check(
      "interview_slots_mode_chk",
      sql`${t.mode} in ('ONLINE', 'OFFLINE')`,
    ),
    check(
      "interview_slots_status_chk",
      sql`${t.status} in ('SCHEDULED', 'RESCHEDULE_REQUESTED', 'COMPLETED', 'CANCELLED')`,
    ),
    check("interview_slots_time_chk", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const evaluations = pgTable(
  "evaluations",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    roundId: uuid("round_id")
      .notNull()
      .references(() => driveRounds.id, { onDelete: "cascade" }),
    evaluatorUserId: uuid("evaluator_user_id")
      .notNull()
      .references(() => profiles.id),
    overallScore: smallint("overall_score").notNull(),
    verdict: text("verdict").notNull(),
    questionNotesJson: jsonb("question_notes_json")
      .$type<Record<string, { score?: number; note?: string }>>()
      .notNull()
      .default({}),
    privateComments: text("private_comments"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reopenedAt: timestamp("reopened_at", { withTimezone: true }),
    reopenReason: text("reopen_reason"),
    reopenedBy: uuid("reopened_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("evaluations_unique_panelist_idx").on(
      t.applicationId,
      t.roundId,
      t.evaluatorUserId,
    ),
    index("evaluations_lookup_idx").on(
      t.applicationId,
      t.roundId,
      t.evaluatorUserId,
    ),
    check(
      "evaluations_score_chk",
      sql`${t.overallScore} between 1 and 10`,
    ),
    check("evaluations_verdict_chk", sql`${t.verdict} in ('PASS', 'FAIL')`),
  ],
);

export const evaluatorCoiFlags = pgTable(
  "evaluator_coi_flags",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    evaluatorUserId: uuid("evaluator_user_id")
      .notNull()
      .references(() => profiles.id),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("evaluator_coi_flags_unique_idx").on(
      t.applicationId,
      t.evaluatorUserId,
    ),
    index("evaluator_coi_flags_club_idx").on(t.clubId),
  ],
);

export const roundSlotOffers = pgTable(
  "round_slot_offers",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    roundId: uuid("round_id")
      .notNull()
      .references(() => driveRounds.id, { onDelete: "cascade" }),
    interviewerUserId: uuid("interviewer_user_id")
      .notNull()
      .references(() => profiles.id),
    mode: text("mode").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    venueRoom: text("venue_room"),
    meetingUrl: text("meeting_url"),
    isJitsi: boolean("is_jitsi").notNull().default(false),
    status: text("status").notNull().default("OPEN"),
    bookedApplicationId: uuid("booked_application_id").references(
      () => applications.id,
      { onDelete: "set null" },
    ),
    bookedInterviewSlotId: uuid("booked_interview_slot_id").references(
      () => interviewSlots.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("round_slot_offers_round_status_idx").on(
      t.roundId,
      t.status,
      t.startsAt,
    ),
    check("round_slot_offers_mode_chk", sql`${t.mode} in ('ONLINE', 'OFFLINE')`),
    check(
      "round_slot_offers_status_chk",
      sql`${t.status} in ('OPEN', 'BOOKED', 'CANCELLED')`,
    ),
    check("round_slot_offers_time_chk", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    roundId: uuid("round_id")
      .notNull()
      .references(() => driveRounds.id, { onDelete: "cascade" }),
    prompt: text("prompt").notNull(),
    optionsJson: jsonb("options_json").$type<string[]>().notNull(),
    correctOptionIndex: smallint("correct_option_index").notNull(),
    points: smallint("points").notNull().default(1),
    sortOrder: smallint("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("quiz_questions_round_order_idx").on(t.roundId, t.sortOrder),
    check("quiz_questions_points_chk", sql`${t.points} >= 1`),
    check(
      "quiz_questions_correct_idx_chk",
      sql`${t.correctOptionIndex} >= 0`,
    ),
  ],
);

export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    roundId: uuid("round_id")
      .notNull()
      .references(() => driveRounds.id, { onDelete: "cascade" }),
    applicantUserId: uuid("applicant_user_id")
      .notNull()
      .references(() => profiles.id),
    durationMinutes: smallint("duration_minutes").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    questionOrderJson: jsonb("question_order_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    optionShuffleJson: jsonb("option_shuffle_json")
      .$type<Record<string, number[]>>()
      .notNull()
      .default({}),
    answersJson: jsonb("answers_json")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    autoScore: smallint("auto_score"),
    maxScore: smallint("max_score"),
    status: text("status").notNull().default("IN_PROGRESS"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("quiz_attempts_app_round_unique_idx").on(
      t.applicationId,
      t.roundId,
    ),
    index("quiz_attempts_applicant_idx").on(t.applicantUserId, t.status),
    check(
      "quiz_attempts_status_chk",
      sql`${t.status} in ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED')`,
    ),
  ],
);
