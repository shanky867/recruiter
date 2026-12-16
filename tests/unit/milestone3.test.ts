import { describe, expect, it } from "vitest";
import {
  canEditApplication,
  checkPositionEligibility,
} from "@/lib/recruitment/eligibility";
import {
  validateFormAnswers,
  type FormFieldSpec,
} from "@/lib/recruitment/form-validator";
import {
  createDriveSchema,
  roundInputSchema,
} from "@/lib/security/drive-validators";

describe("Position eligibility engine", () => {
  const rrCseSem4 = { campus: "RR", branch: "CSE", semester: 4 };

  it("allows openToAll positions regardless of student profile", () => {
    const res = checkPositionEligibility(rrCseSem4, {
      openToAll: true,
      allowedCampuses: ["EC"],
      allowedBranches: ["ECE"],
      allowedSemesters: [6],
    });
    expect(res).toEqual({ eligible: true, reasons: [] });
  });

  it("hard-blocks ineligible campus, branch, or semester with clear reasons", () => {
    const res = checkPositionEligibility(rrCseSem4, {
      openToAll: false,
      allowedCampuses: ["EC"],
      allowedBranches: ["ECE", "EEE"],
      allowedSemesters: [5, 6],
    });
    expect(res.eligible).toBe(false);
    expect(res.reasons).toHaveLength(3);
  });
});

describe("Application editability & deadline state machine", () => {
  const future = new Date(Date.now() + 3600_000);
  const past = new Date(Date.now() - 3600_000);

  it("allows editing SUBMITTED R1 applications before deadline", () => {
    expect(
      canEditApplication({
        status: "SUBMITTED",
        driveStatus: "OPEN",
        closesAt: future,
        lateOverrideUntil: null,
        currentRoundNumber: 1,
      }).editable,
    ).toBe(true);
  });

  it("locks after deadline unless Lead granted an active late override", () => {
    expect(
      canEditApplication({
        status: "SUBMITTED",
        driveStatus: "OPEN",
        closesAt: past,
        lateOverrideUntil: null,
        currentRoundNumber: 1,
      }).editable,
    ).toBe(false);

    expect(
      canEditApplication({
        status: "SUBMITTED",
        driveStatus: "CLOSED",
        closesAt: past,
        lateOverrideUntil: future,
        currentRoundNumber: 1,
      }).editable,
    ).toBe(true);
  });

  it("locks immediately once shortlisted past Round 1", () => {
    expect(
      canEditApplication({
        status: "SHORTLISTED",
        driveStatus: "OPEN",
        closesAt: future,
        lateOverrideUntil: future,
        currentRoundNumber: 2,
      }).editable,
    ).toBe(false);
  });
});

describe("8-type Form Builder answer validator", () => {
  const fields: FormFieldSpec[] = [
    {
      id: "f1",
      positionId: null,
      fieldType: "SHORT_TEXT",
      label: "Tagline",
      isRequired: true,
      validationJson: { minLength: 3, maxLength: 50 },
    },
    {
      id: "f2",
      positionId: null,
      fieldType: "PARAGRAPH",
      label: "Motivation",
      isRequired: true,
    },
    {
      id: "f3",
      positionId: null,
      fieldType: "MCQ",
      label: "Track",
      isRequired: true,
      optionsJson: { choices: ["Systems", "AI"] },
    },
    {
      id: "f4",
      positionId: null,
      fieldType: "CHECKBOXES",
      label: "Skills",
      isRequired: true,
      optionsJson: { choices: ["TS", "SQL", "Rust"] },
    },
    {
      id: "f5",
      positionId: null,
      fieldType: "DROPDOWN",
      label: "T-Shirt",
      isRequired: false,
      optionsJson: { choices: ["S", "M", "L"] },
    },
    {
      id: "f6",
      positionId: null,
      fieldType: "URL",
      label: "Resume URL",
      isRequired: true,
    },
    {
      id: "f7",
      positionId: null,
      fieldType: "DATETIME",
      label: "Available From",
      isRequired: true,
    },
    {
      id: "f8",
      positionId: null,
      fieldType: "LINEAR_SCALE",
      label: "Git Comfort",
      isRequired: true,
      optionsJson: { scaleMin: 1, scaleMax: 5 },
    },
  ];

  it("accepts valid answers across all 8 field types", () => {
    const res = validateFormAnswers(fields, {
      f1: "Backend Dev",
      f2: "I love building distributed systems.",
      f3: "Systems",
      f4: ["TS", "SQL"],
      f5: "M",
      f6: "https://drive.google.com/file/d/123",
      f7: "2027-01-05T10:00",
      f8: 4,
    });
    expect(res.ok).toBe(true);
  });

  it("rejects insecure URLs, invalid choices, and out-of-range scales", () => {
    const res = validateFormAnswers(fields, {
      f1: "Hi",
      f2: "",
      f3: "InvalidOption",
      f4: [],
      f6: "http://drive.google.com/insecure",
      f7: "not-a-date",
      f8: 9,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(Object.keys(res.fieldErrors)).toEqual([
        "f1",
        "f2",
        "f3",
        "f4",
        "f6",
        "f7",
        "f8",
      ]);
    }
  });
});

describe("Drive & Round Zod schemas", () => {
  it("validates drive cap and rejects non-https meeting URLs", () => {
    expect(
      createDriveSchema.safeParse({
        clubId: "01941234-5678-7abc-8def-123456789001",
        title: "Spring 2027",
        slug: "spring-2027",
        maxRolesPerApplicant: 2,
      }).success,
    ).toBe(true);

    expect(
      roundInputSchema.safeParse({
        roundNumber: 2,
        name: "Tech Round",
        mode: "ONLINE",
        defaultMeetingUrl: "http://meet.google.com/abc",
      }).success,
    ).toBe(false);
  });
});
