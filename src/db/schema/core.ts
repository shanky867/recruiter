import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { generateUuidV7 } from "@/lib/utils/uuidv7";

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey(),
    srn: text("srn"),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    campus: text("campus").notNull(),
    branch: text("branch").notNull(),
    semester: smallint("semester").notNull(),
    avatarUrl: text("avatar_url"),
    isSuperAdmin: boolean("is_super_admin").notNull().default(false),
    isBanned: boolean("is_banned").notNull().default(false),
    dpdpConsentAt: timestamp("dpdp_consent_at", { withTimezone: true }).notNull(),
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("profiles_srn_unique_idx")
      .on(t.srn)
      .where(sql`${t.srn} is not null`),
    index("profiles_email_idx").on(t.email),
    check("profiles_campus_chk", sql`${t.campus} in ('RR', 'EC')`),
    check("profiles_semester_chk", sql`${t.semester} between 1 and 8`),
    check(
      "profiles_srn_upper_chk",
      sql`${t.srn} is null or ${t.srn} = upper(${t.srn})`,
    ),
  ],
);

export const clubs = pgTable(
  "clubs",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    tagline: text("tagline"),
    category: text("category").notNull(),
    campus: text("campus").notNull(),
    description: text("description"),
    vision: text("vision"),
    logoUrl: text("logo_url"),
    bannerUrl: text("banner_url"),
    accentColor: text("accent_color").notNull().default("#2563EB"),
    customThemeCss: text("custom_theme_css"),
    socialLinksJson: jsonb("social_links_json")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    status: text("status").notNull().default("ACTIVE"),
    wizardCompletedAt: timestamp("wizard_completed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("clubs_slug_unique_idx").on(t.slug),
    index("clubs_status_campus_idx").on(t.status, t.campus),
    check("clubs_campus_chk", sql`${t.campus} in ('RR', 'EC', 'BOTH')`),
    check("clubs_status_chk", sql`${t.status} in ('ACTIVE', 'SUSPENDED')`),
  ],
);

export const clubDomains = pgTable(
  "club_domains",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    sortOrder: smallint("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("club_domains_club_slug_unique_idx").on(t.clubId, t.slug),
    index("club_domains_club_id_idx").on(t.clubId),
  ],
);

export const clubAnnouncements = pgTable(
  "club_announcements",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    domainId: uuid("domain_id").references(() => clubDomains.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    visibility: text("visibility").notNull(),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("club_announcements_club_vis_idx").on(
      t.clubId,
      t.visibility,
      t.createdAt,
    ),
    check(
      "club_announcements_visibility_chk",
      sql`${t.visibility} in ('PUBLIC', 'MEMBERS_ONLY')`,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "cascade",
    }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    actionUrl: text("action_url"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("notifications_user_unread_idx")
      .on(t.userId, t.createdAt)
      .where(sql`${t.readAt} is null`),
    index("notifications_user_created_idx").on(t.userId, t.createdAt),
  ],
);
