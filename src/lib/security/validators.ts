import { z } from "zod";

export const PESU_CAMPUSES = ["RR", "EC"] as const;
export type PesuCampus = (typeof PESU_CAMPUSES)[number];

export const CLUB_CAMPUSES = ["RR", "EC", "BOTH"] as const;
export type ClubCampus = (typeof CLUB_CAMPUSES)[number];

export const PESU_BRANCHES = [
  "CSE",
  "CSE (AI & ML)",
  "ECE",
  "EEE",
  "ME",
  "BT",
  "Design",
  "BBA",
  "MBA",
  "MCA",
  "Other",
] as const;

/** Normalize a PESU SRN by trimming whitespace and uppercasing. */
export function normalizeSrn(raw: string): string {
  return raw.trim().toUpperCase();
}

export const PESU_SRN_REGEX = /^PES[12](UG|PG)\d{2}[A-Z]{2,4}\d{3}$/;

export const srnSchema = z
  .string()
  .transform(normalizeSrn)
  .refine((val) => PESU_SRN_REGEX.test(val), {
    message: "Enter a valid PESU SRN (e.g. PES1UG24CS001 or PES2UG23EC104)",
  });

/** Strict HTTPS-only URL validator with embedded-credential rejection. */
export const httpsUrlSchema = z
  .string()
  .trim()
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return (
        parsed.protocol === "https:" &&
        parsed.username === "" &&
        parsed.password === "" &&
        parsed.hostname.includes(".")
      );
    } catch {
      return false;
    }
  }, "Must be a valid https:// URL without embedded credentials");

export const phoneSchema = z
  .string()
  .trim()
  .transform((val) => val.replace(/[\s\-()]/g, ""))
  .refine((val) => val === "" || /^\+?\d{10,15}$/.test(val), {
    message: "Enter a valid 10-15 digit phone number",
  });

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(100, "Full name must be at most 100 characters"),
  srn: srnSchema,
  campus: z.enum(PESU_CAMPUSES),
  branch: z.enum(PESU_BRANCHES),
  semester: z.coerce
    .number()
    .int()
    .min(1, "Semester must be between 1 and 8")
    .max(8, "Semester must be between 1 and 8"),
  phone: phoneSchema.optional().default(""),
  dpdpConsent: z.literal(true, {
    message: "You must accept the DPDP privacy & data processing notice",
  }),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required").max(128),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
