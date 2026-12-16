CREATE TABLE "club_announcements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"domain_id" uuid,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"visibility" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_announcements_visibility_chk" CHECK ("club_announcements"."visibility" in ('PUBLIC', 'MEMBERS_ONLY'))
);
--> statement-breakpoint
CREATE TABLE "club_domains" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clubs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"tagline" text,
	"category" text NOT NULL,
	"campus" text NOT NULL,
	"description" text,
	"vision" text,
	"logo_url" text,
	"banner_url" text,
	"accent_color" text DEFAULT '#2563EB' NOT NULL,
	"social_links_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"wizard_completed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clubs_campus_chk" CHECK ("clubs"."campus" in ('RR', 'EC', 'BOTH')),
	CONSTRAINT "clubs_status_chk" CHECK ("clubs"."status" in ('ACTIVE', 'SUSPENDED'))
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"club_id" uuid,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"action_url" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"srn" text,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"campus" text NOT NULL,
	"branch" text NOT NULL,
	"semester" smallint NOT NULL,
	"avatar_url" text,
	"is_super_admin" boolean DEFAULT false NOT NULL,
	"is_banned" boolean DEFAULT false NOT NULL,
	"dpdp_consent_at" timestamp with time zone NOT NULL,
	"anonymized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_campus_chk" CHECK ("profiles"."campus" in ('RR', 'EC')),
	CONSTRAINT "profiles_semester_chk" CHECK ("profiles"."semester" between 1 and 8),
	CONSTRAINT "profiles_srn_upper_chk" CHECK ("profiles"."srn" is null or "profiles"."srn" = upper("profiles"."srn"))
);
--> statement-breakpoint
CREATE TABLE "club_members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"primary_domain_id" uuid,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_members_status_chk" CHECK ("club_members"."status" in ('ACTIVE', 'INACTIVE', 'ALUMNI', 'REMOVED'))
);
--> statement-breakpoint
CREATE TABLE "club_role_permissions" (
	"role_id" uuid NOT NULL,
	"permission_key" text NOT NULL,
	CONSTRAINT "club_role_permissions_role_id_permission_key_pk" PRIMARY KEY("role_id","permission_key")
);
--> statement-breakpoint
CREATE TABLE "club_roles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"rank" smallint NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_roles_rank_chk" CHECK ("club_roles"."rank" between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "member_role_assignments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_member_id" uuid NOT NULL,
	"club_role_id" uuid NOT NULL,
	"scope_domain_id" uuid,
	"assigned_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"drive_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"club_id" uuid NOT NULL,
	"applicant_user_id" uuid NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"current_round_id" uuid,
	"answers_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"late_override_until" timestamp with time zone,
	"late_override_by" uuid,
	"offer_expires_at" timestamp with time zone,
	"manual_tiebreak_rank" smallint,
	"dpdp_consent_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "applications_status_chk" CHECK ("applications"."status" in ('DRAFT', 'SUBMITTED', 'SHORTLISTED', 'WAITLISTED', 'OFFERED', 'ACCEPTED', 'DECLINED', 'REJECTED', 'WITHDRAWN'))
);
--> statement-breakpoint
CREATE TABLE "drawn_question_sets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"draw_version" smallint DEFAULT 1 NOT NULL,
	"seed" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"shortage_warning" text,
	"questions_snapshot_json" jsonb NOT NULL,
	"drawn_by" uuid,
	"regenerate_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drive_positions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"drive_id" uuid NOT NULL,
	"club_id" uuid NOT NULL,
	"domain_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"seats" smallint NOT NULL,
	"target_role_id" uuid NOT NULL,
	"open_to_all" boolean DEFAULT false NOT NULL,
	"allowed_campuses" text[] DEFAULT '{}' NOT NULL,
	"allowed_branches" text[] DEFAULT '{}' NOT NULL,
	"allowed_semesters" smallint[] DEFAULT '{}' NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drive_positions_seats_chk" CHECK ("drive_positions"."seats" >= 1)
);
--> statement-breakpoint
CREATE TABLE "drive_rounds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"drive_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"club_id" uuid NOT NULL,
	"round_number" smallint NOT NULL,
	"name" text NOT NULL,
	"mode" text NOT NULL,
	"default_venue" text,
	"default_meeting_url" text,
	"question_recipe_json" jsonb,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drive_rounds_number_chk" CHECK ("drive_rounds"."round_number" >= 1),
	CONSTRAINT "drive_rounds_mode_chk" CHECK ("drive_rounds"."mode" in ('ASYNC_FORM', 'ONLINE', 'OFFLINE'))
);
--> statement-breakpoint
CREATE TABLE "evaluations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"evaluator_user_id" uuid NOT NULL,
	"overall_score" smallint NOT NULL,
	"verdict" text NOT NULL,
	"question_notes_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"private_comments" text,
	"submitted_at" timestamp with time zone,
	"reopened_at" timestamp with time zone,
	"reopen_reason" text,
	"reopened_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evaluations_score_chk" CHECK ("evaluations"."overall_score" between 1 and 10),
	CONSTRAINT "evaluations_verdict_chk" CHECK ("evaluations"."verdict" in ('PASS', 'FAIL'))
);
--> statement-breakpoint
CREATE TABLE "evaluator_coi_flags" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"evaluator_user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "interview_slots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"applicant_user_id" uuid NOT NULL,
	"interviewer_user_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"venue_room" text,
	"meeting_url" text,
	"is_jitsi" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'SCHEDULED' NOT NULL,
	"reschedule_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_slots_mode_chk" CHECK ("interview_slots"."mode" in ('ONLINE', 'OFFLINE')),
	CONSTRAINT "interview_slots_status_chk" CHECK ("interview_slots"."status" in ('SCHEDULED', 'RESCHEDULE_REQUESTED', 'COMPLETED', 'CANCELLED')),
	CONSTRAINT "interview_slots_time_chk" CHECK ("interview_slots"."ends_at" > "interview_slots"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "question_bank_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"domain_id" uuid NOT NULL,
	"position_hint" text,
	"prompt" text NOT NULL,
	"reference_answer" text NOT NULL,
	"difficulty" text NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_bank_difficulty_chk" CHECK ("question_bank_items"."difficulty" in ('EASY', 'MEDIUM', 'HARD'))
);
--> statement-breakpoint
CREATE TABLE "recruitment_drives" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"opens_at" timestamp with time zone,
	"closes_at" timestamp with time zone,
	"max_roles_per_applicant" smallint DEFAULT 2 NOT NULL,
	"dual_role_offer_policy" text DEFAULT 'PICK_ONE' NOT NULL,
	"anonymous_r1" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"dpdp_purge_due_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recruitment_drives_status_chk" CHECK ("recruitment_drives"."status" in ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED')),
	CONSTRAINT "recruitment_drives_max_roles_chk" CHECK ("recruitment_drives"."max_roles_per_applicant" >= 1),
	CONSTRAINT "recruitment_drives_offer_policy_chk" CHECK ("recruitment_drives"."dual_role_offer_policy" in ('ALLOW_MULTIPLE', 'PICK_ONE'))
);
--> statement-breakpoint
CREATE TABLE "round_evaluators" (
	"round_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"club_id" uuid NOT NULL,
	"assigned_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "round_evaluators_round_id_user_id_pk" PRIMARY KEY("round_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "form_fields" (
	"id" uuid PRIMARY KEY NOT NULL,
	"form_id" uuid NOT NULL,
	"position_id" uuid,
	"field_type" text NOT NULL,
	"label" text NOT NULL,
	"help_text" text,
	"is_required" boolean DEFAULT false NOT NULL,
	"options_json" jsonb,
	"validation_json" jsonb,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_fields_type_chk" CHECK ("form_fields"."field_type" in ('SHORT_TEXT', 'PARAGRAPH', 'MCQ', 'CHECKBOXES', 'DROPDOWN', 'URL', 'DATETIME', 'LINEAR_SCALE'))
);
--> statement-breakpoint
CREATE TABLE "forms" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid NOT NULL,
	"owner_type" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forms_owner_type_chk" CHECK ("forms"."owner_type" in ('RECRUITMENT_DRIVE', 'EVENT'))
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"club_id" uuid,
	"actor_user_id" uuid NOT NULL,
	"impersonated_user_id" uuid,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid,
	"diff_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit_buckets" (
	"bucket_key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"hit_count" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "club_announcements" ADD CONSTRAINT "club_announcements_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_announcements" ADD CONSTRAINT "club_announcements_domain_id_club_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."club_domains"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_announcements" ADD CONSTRAINT "club_announcements_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_domains" ADD CONSTRAINT "club_domains_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_members" ADD CONSTRAINT "club_members_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_members" ADD CONSTRAINT "club_members_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_members" ADD CONSTRAINT "club_members_primary_domain_id_club_domains_id_fk" FOREIGN KEY ("primary_domain_id") REFERENCES "public"."club_domains"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_role_permissions" ADD CONSTRAINT "club_role_permissions_role_id_club_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."club_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_roles" ADD CONSTRAINT "club_roles_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_role_assignments" ADD CONSTRAINT "member_role_assignments_club_member_id_club_members_id_fk" FOREIGN KEY ("club_member_id") REFERENCES "public"."club_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_role_assignments" ADD CONSTRAINT "member_role_assignments_club_role_id_club_roles_id_fk" FOREIGN KEY ("club_role_id") REFERENCES "public"."club_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_role_assignments" ADD CONSTRAINT "member_role_assignments_scope_domain_id_club_domains_id_fk" FOREIGN KEY ("scope_domain_id") REFERENCES "public"."club_domains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_role_assignments" ADD CONSTRAINT "member_role_assignments_assigned_by_profiles_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_drive_id_recruitment_drives_id_fk" FOREIGN KEY ("drive_id") REFERENCES "public"."recruitment_drives"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_position_id_drive_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."drive_positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_applicant_user_id_profiles_id_fk" FOREIGN KEY ("applicant_user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_current_round_id_drive_rounds_id_fk" FOREIGN KEY ("current_round_id") REFERENCES "public"."drive_rounds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_late_override_by_profiles_id_fk" FOREIGN KEY ("late_override_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drawn_question_sets" ADD CONSTRAINT "drawn_question_sets_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drawn_question_sets" ADD CONSTRAINT "drawn_question_sets_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drawn_question_sets" ADD CONSTRAINT "drawn_question_sets_round_id_drive_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."drive_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drawn_question_sets" ADD CONSTRAINT "drawn_question_sets_drawn_by_profiles_id_fk" FOREIGN KEY ("drawn_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_positions" ADD CONSTRAINT "drive_positions_drive_id_recruitment_drives_id_fk" FOREIGN KEY ("drive_id") REFERENCES "public"."recruitment_drives"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_positions" ADD CONSTRAINT "drive_positions_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_positions" ADD CONSTRAINT "drive_positions_domain_id_club_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."club_domains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_positions" ADD CONSTRAINT "drive_positions_target_role_id_club_roles_id_fk" FOREIGN KEY ("target_role_id") REFERENCES "public"."club_roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_rounds" ADD CONSTRAINT "drive_rounds_drive_id_recruitment_drives_id_fk" FOREIGN KEY ("drive_id") REFERENCES "public"."recruitment_drives"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_rounds" ADD CONSTRAINT "drive_rounds_position_id_drive_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."drive_positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_rounds" ADD CONSTRAINT "drive_rounds_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_round_id_drive_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."drive_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_evaluator_user_id_profiles_id_fk" FOREIGN KEY ("evaluator_user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_reopened_by_profiles_id_fk" FOREIGN KEY ("reopened_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluator_coi_flags" ADD CONSTRAINT "evaluator_coi_flags_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluator_coi_flags" ADD CONSTRAINT "evaluator_coi_flags_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluator_coi_flags" ADD CONSTRAINT "evaluator_coi_flags_evaluator_user_id_profiles_id_fk" FOREIGN KEY ("evaluator_user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_round_id_drive_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."drive_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_applicant_user_id_profiles_id_fk" FOREIGN KEY ("applicant_user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_interviewer_user_id_profiles_id_fk" FOREIGN KEY ("interviewer_user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_bank_items" ADD CONSTRAINT "question_bank_items_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_bank_items" ADD CONSTRAINT "question_bank_items_domain_id_club_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."club_domains"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_bank_items" ADD CONSTRAINT "question_bank_items_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recruitment_drives" ADD CONSTRAINT "recruitment_drives_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recruitment_drives" ADD CONSTRAINT "recruitment_drives_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_evaluators" ADD CONSTRAINT "round_evaluators_round_id_drive_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."drive_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_evaluators" ADD CONSTRAINT "round_evaluators_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_evaluators" ADD CONSTRAINT "round_evaluators_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_evaluators" ADD CONSTRAINT "round_evaluators_assigned_by_profiles_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_fields" ADD CONSTRAINT "form_fields_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_fields" ADD CONSTRAINT "form_fields_position_id_drive_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."drive_positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_profiles_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_impersonated_user_id_profiles_id_fk" FOREIGN KEY ("impersonated_user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "club_announcements_club_vis_idx" ON "club_announcements" USING btree ("club_id","visibility","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "club_domains_club_slug_unique_idx" ON "club_domains" USING btree ("club_id","slug");--> statement-breakpoint
CREATE INDEX "club_domains_club_id_idx" ON "club_domains" USING btree ("club_id");--> statement-breakpoint
CREATE UNIQUE INDEX "clubs_slug_unique_idx" ON "clubs" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "clubs_status_campus_idx" ON "clubs" USING btree ("status","campus");--> statement-breakpoint
CREATE INDEX "notifications_user_unread_idx" ON "notifications" USING btree ("user_id","created_at") WHERE "notifications"."read_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_srn_unique_idx" ON "profiles" USING btree ("srn") WHERE "profiles"."srn" is not null;--> statement-breakpoint
CREATE INDEX "profiles_email_idx" ON "profiles" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "club_members_club_user_unique_idx" ON "club_members" USING btree ("club_id","user_id");--> statement-breakpoint
CREATE INDEX "club_members_active_lookup_idx" ON "club_members" USING btree ("user_id","club_id") WHERE "club_members"."status" = 'ACTIVE';--> statement-breakpoint
CREATE INDEX "club_members_club_status_idx" ON "club_members" USING btree ("club_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "club_roles_club_slug_unique_idx" ON "club_roles" USING btree ("club_id","slug");--> statement-breakpoint
CREATE INDEX "club_roles_club_id_idx" ON "club_roles" USING btree ("club_id");--> statement-breakpoint
CREATE UNIQUE INDEX "member_role_assignments_unique_scope_idx" ON "member_role_assignments" USING btree ("club_member_id","club_role_id",coalesce("scope_domain_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE INDEX "member_role_assignments_member_idx" ON "member_role_assignments" USING btree ("club_member_id","club_role_id","scope_domain_id");--> statement-breakpoint
CREATE UNIQUE INDEX "applications_position_applicant_unique_idx" ON "applications" USING btree ("position_id","applicant_user_id");--> statement-breakpoint
CREATE INDEX "applications_active_coi_idx" ON "applications" USING btree ("drive_id","applicant_user_id") WHERE "applications"."status" <> 'WITHDRAWN';--> statement-breakpoint
CREATE INDEX "applications_pipeline_idx" ON "applications" USING btree ("position_id","status","submitted_at");--> statement-breakpoint
CREATE INDEX "applications_applicant_idx" ON "applications" USING btree ("applicant_user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "drawn_question_sets_version_unique_idx" ON "drawn_question_sets" USING btree ("application_id","round_id","draw_version");--> statement-breakpoint
CREATE UNIQUE INDEX "drawn_question_sets_active_idx" ON "drawn_question_sets" USING btree ("application_id","round_id") WHERE "drawn_question_sets"."is_active" = true;--> statement-breakpoint
CREATE INDEX "drawn_question_sets_club_idx" ON "drawn_question_sets" USING btree ("club_id","round_id");--> statement-breakpoint
CREATE INDEX "drive_positions_drive_idx" ON "drive_positions" USING btree ("drive_id","sort_order");--> statement-breakpoint
CREATE INDEX "drive_positions_club_domain_idx" ON "drive_positions" USING btree ("club_id","domain_id");--> statement-breakpoint
CREATE UNIQUE INDEX "drive_rounds_pos_round_unique_idx" ON "drive_rounds" USING btree ("position_id","round_number");--> statement-breakpoint
CREATE INDEX "drive_rounds_club_drive_idx" ON "drive_rounds" USING btree ("club_id","drive_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluations_unique_panelist_idx" ON "evaluations" USING btree ("application_id","round_id","evaluator_user_id");--> statement-breakpoint
CREATE INDEX "evaluations_lookup_idx" ON "evaluations" USING btree ("application_id","round_id","evaluator_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evaluator_coi_flags_unique_idx" ON "evaluator_coi_flags" USING btree ("application_id","evaluator_user_id");--> statement-breakpoint
CREATE INDEX "evaluator_coi_flags_club_idx" ON "evaluator_coi_flags" USING btree ("club_id");--> statement-breakpoint
CREATE INDEX "interview_slots_interviewer_idx" ON "interview_slots" USING btree ("interviewer_user_id","starts_at");--> statement-breakpoint
CREATE INDEX "interview_slots_applicant_idx" ON "interview_slots" USING btree ("applicant_user_id","starts_at");--> statement-breakpoint
CREATE INDEX "interview_slots_app_round_idx" ON "interview_slots" USING btree ("application_id","round_id");--> statement-breakpoint
CREATE INDEX "question_bank_draw_idx" ON "question_bank_items" USING btree ("club_id","domain_id","difficulty") WHERE "question_bank_items"."is_active" = true;--> statement-breakpoint
CREATE INDEX "question_bank_tags_gin_idx" ON "question_bank_items" USING gin ("tags");--> statement-breakpoint
CREATE UNIQUE INDEX "recruitment_drives_club_slug_unique_idx" ON "recruitment_drives" USING btree ("club_id","slug");--> statement-breakpoint
CREATE INDEX "recruitment_drives_club_status_idx" ON "recruitment_drives" USING btree ("club_id","status");--> statement-breakpoint
CREATE INDEX "round_evaluators_user_idx" ON "round_evaluators" USING btree ("user_id","club_id");--> statement-breakpoint
CREATE INDEX "form_fields_form_order_idx" ON "form_fields" USING btree ("form_id","position_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "forms_owner_unique_idx" ON "forms" USING btree ("owner_type","owner_id");--> statement-breakpoint
CREATE INDEX "forms_club_id_idx" ON "forms" USING btree ("club_id");--> statement-breakpoint
CREATE INDEX "audit_logs_club_created_idx" ON "audit_logs" USING btree ("club_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_user_id","created_at");