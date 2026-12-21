import { z } from "zod";
import { isValidHexColor } from "@/lib/utils/contrast";
import { CLUB_CAMPUSES, httpsUrlSchema } from "./validators";

export const CLUB_CATEGORIES = [
  "Technical",
  "Engineering",
  "Cultural",
  "Design & Media",
  "Literary & Debate",
  "Entrepreneurship",
  "Social Impact",
  "Sports & Gaming",
  "Other",
] as const;

export const clubSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Slug must be at least 2 characters")
  .max(48, "Slug must be at most 48 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug can only contain lowercase letters, numbers, and hyphens",
  );

export const createClubSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: clubSlugSchema,
  category: z.enum(CLUB_CATEGORIES),
  campus: z.enum(CLUB_CAMPUSES),
  tagline: z.string().trim().max(160).optional().default(""),
  initialHeadIdentifier: z
    .string()
    .trim()
    .min(3, "Enter the initial Co-Head's SRN or email"),
});

const optionalHttpsUrl = z
  .string()
  .trim()
  .refine(
    (val) => val === "" || httpsUrlSchema.safeParse(val).success,
    "Social links must start with https:// and contain no embedded credentials",
  );

export const wizardPayloadSchema = z.object({
  clubId: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  category: z.enum(CLUB_CATEGORIES),
  campus: z.enum(CLUB_CAMPUSES),
  tagline: z.string().trim().max(160).optional().default(""),
  description: z.string().trim().max(4000).optional().default(""),
  vision: z.string().trim().max(2000).optional().default(""),
  accentColor: z
    .string()
    .trim()
    .refine(isValidHexColor, "Enter a valid #RRGGBB hex color"),
  customThemeCss: z.string().max(8192).optional().default(""),
  socialLinks: z.object({
    website: optionalHttpsUrl.default(""),
    instagram: optionalHttpsUrl.default(""),
    github: optionalHttpsUrl.default(""),
    linkedin: optionalHttpsUrl.default(""),
  }),
  newDomains: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(50),
        description: z.string().trim().max(240).optional().default(""),
      }),
    )
    .max(20)
    .default([]),
});

export const announcementSchema = z.object({
  clubId: z.string().uuid(),
  domainId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(5).max(4000),
  visibility: z.enum(["PUBLIC", "MEMBERS_ONLY"]),
});

export const memberStatusSchema = z.enum([
  "ACTIVE",
  "INACTIVE",
  "ALUMNI",
  "REMOVED",
]);

export function isValidClubDeleteConfirmation(
  clubSlug: string,
  typedConfirmation: string,
): boolean {
  const expected = clubSlug.trim().toLowerCase();
  return expected.length > 0 && typedConfirmation.trim().toLowerCase() === expected;
}

export type WizardPayloadInput = z.infer<typeof wizardPayloadSchema>;
