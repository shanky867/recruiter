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
import { clubs } from "./core";
import { drivePositions } from "./recruitment";

export const FORM_FIELD_TYPES = [
  "SHORT_TEXT",
  "PARAGRAPH",
  "MCQ",
  "CHECKBOXES",
  "DROPDOWN",
  "URL",
  "DATETIME",
  "LINEAR_SCALE",
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export interface FormFieldOptions {
  choices?: string[];
  minLabel?: string;
  maxLabel?: string;
  scaleMin?: number;
  scaleMax?: number;
}

export interface FormFieldCondition {
  dependsOnFieldId: string;
  operator: "EQUALS" | "NOT_EQUALS" | "INCLUDES" | "NOT_EMPTY";
  value?: string;
}

export interface FormFieldValidation {
  minLength?: number;
  maxLength?: number;
  placeholder?: string;
  showWhen?: FormFieldCondition;
}

export const forms = pgTable(
  "forms",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    ownerType: text("owner_type").notNull(),
    ownerId: uuid("owner_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("forms_owner_unique_idx").on(t.ownerType, t.ownerId),
    index("forms_club_id_idx").on(t.clubId),
    check(
      "forms_owner_type_chk",
      sql`${t.ownerType} in ('RECRUITMENT_DRIVE', 'EVENT')`,
    ),
  ],
);

export const formFields = pgTable(
  "form_fields",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => generateUuidV7()),
    formId: uuid("form_id")
      .notNull()
      .references(() => forms.id, { onDelete: "cascade" }),
    positionId: uuid("position_id").references(() => drivePositions.id, {
      onDelete: "cascade",
    }),
    fieldType: text("field_type").$type<FormFieldType>().notNull(),
    label: text("label").notNull(),
    helpText: text("help_text"),
    isRequired: boolean("is_required").notNull().default(false),
    optionsJson: jsonb("options_json").$type<FormFieldOptions>(),
    validationJson: jsonb("validation_json").$type<FormFieldValidation>(),
    sortOrder: smallint("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("form_fields_form_order_idx").on(t.formId, t.positionId, t.sortOrder),
    check(
      "form_fields_type_chk",
      sql`${t.fieldType} in ('SHORT_TEXT', 'PARAGRAPH', 'MCQ', 'CHECKBOXES', 'DROPDOWN', 'URL', 'DATETIME', 'LINEAR_SCALE')`,
    ),
  ],
);
