import { z } from "zod";
import { FORM_FIELD_TYPES } from "@/db/schema/forms";
import { httpsUrlSchema, PESU_BRANCHES, PESU_CAMPUSES } from "./validators";

export const driveSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(60)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Drive slug can only contain lowercase letters, numbers, and hyphens",
  );

export const createDriveSchema = z.object({
  clubId: z.string().uuid(),
  title: z.string().trim().min(3).max(120),
  slug: driveSlugSchema,
  description: z.string().trim().max(4000).optional().default(""),
  opensAt: z.string().optional().default(""),
  closesAt: z.string().optional().default(""),
  maxRolesPerApplicant: z.coerce.number().int().min(1).max(10).default(2),
  dualRoleOfferPolicy: z
    .enum(["ALLOW_MULTIPLE", "PICK_ONE"])
    .default("PICK_ONE"),
  anonymousR1: z.boolean().default(false),
});

export const updateDriveSchema = createDriveSchema.extend({
  driveId: z.string().uuid(),
  status: z.enum(["DRAFT", "OPEN", "CLOSED", "ARCHIVED"]),
});

export const positionInputSchema = z.object({
  clubId: z.string().uuid(),
  driveId: z.string().uuid(),
  positionId: z.string().uuid().optional(),
  domainId: z.string().uuid(),
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(2000).optional().default(""),
  seats: z.coerce.number().int().min(1).max(200),
  targetRoleId: z.string().uuid(),
  openToAll: z.boolean().default(false),
  allowedCampuses: z.array(z.enum(PESU_CAMPUSES)).default([]),
  allowedBranches: z.array(z.enum(PESU_BRANCHES)).default([]),
  allowedSemesters: z.array(z.coerce.number().int().min(1).max(8)).default([]),
});

export const formFieldInputSchema = z.object({
  id: z.string().uuid().optional(),
  positionId: z.string().uuid().nullable(),
  fieldType: z.enum(FORM_FIELD_TYPES),
  label: z.string().trim().min(1, "Question label is required").max(250),
  helpText: z.string().trim().max(500).optional().default(""),
  isRequired: z.boolean().default(false),
  optionsJson: z
    .object({
      choices: z.array(z.string().trim().min(1).max(200)).optional(),
      minLabel: z.string().trim().max(60).optional(),
      maxLabel: z.string().trim().max(60).optional(),
      scaleMin: z.coerce.number().int().min(0).max(5).optional(),
      scaleMax: z.coerce.number().int().min(2).max(10).optional(),
    })
    .nullable()
    .optional(),
  validationJson: z
    .object({
      minLength: z.coerce.number().int().min(0).max(5000).optional(),
      maxLength: z.coerce.number().int().min(1).max(10000).optional(),
      placeholder: z.string().trim().max(160).optional(),
      showWhen: z
        .object({
          dependsOnFieldId: z.string().uuid(),
          operator: z.enum(["EQUALS", "NOT_EQUALS", "INCLUDES", "NOT_EMPTY"]),
          value: z.string().trim().max(200).optional(),
        })
        .optional(),
    })
    .nullable()
    .optional(),
  sortOrder: z.number().int().min(0),
});

const optionalHttpsUrl = z
  .string()
  .trim()
  .refine(
    (val) => val === "" || httpsUrlSchema.safeParse(val).success,
    "Default meeting URL must start with https://",
  );

export const roundInputSchema = z.object({
  id: z.string().uuid().optional(),
  roundNumber: z.number().int().min(1).max(20),
  name: z.string().trim().min(2).max(80),
  mode: z.enum(["ASYNC_FORM", "ONLINE", "OFFLINE"]),
  defaultVenue: z.string().trim().max(160).optional().default(""),
  defaultMeetingUrl: optionalHttpsUrl.default(""),
  evaluatorUserIds: z.array(z.string().uuid()).default([]),
  questionRecipeJson: z
    .object({
      easy: z.coerce.number().int().min(0).max(20).default(0),
      medium: z.coerce.number().int().min(0).max(20).default(0),
      hard: z.coerce.number().int().min(0).max(20).default(0),
      tags: z.array(z.string().trim().min(1).max(40)).default([]),
    })
    .nullable()
    .optional(),
});
