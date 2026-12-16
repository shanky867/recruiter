import { describe, expect, it } from "vitest";
import { validateCustomRolePermissions, type PermissionKey } from "@/lib/rbac/constants";
import { isFieldVisible } from "@/lib/recruitment/form-branching";
import { validateFormAnswers, type FormFieldSpec } from "@/lib/recruitment/form-validator";
import {
  buildDeterministicQuizPlan,
  gradeQuizAttempt,
  isAttemptExpired,
} from "@/lib/recruitment/quiz";
import { computeDrawSeed } from "@/lib/recruitment/question-draw";

describe("Phase 1B — Custom Roles, Form Branching & Timed Quizzes", () => {
  it("evaluates conditional visibility and skips hidden required fields during validation", () => {
    const parent: FormFieldSpec = {
      id: "00000000-0000-0000-0000-000000000001",
      positionId: null,
      fieldType: "MCQ",
      label: "Have you built a project before?",
      isRequired: true,
      optionsJson: { choices: ["Yes", "No"] },
    };
    const child: FormFieldSpec = {
      id: "00000000-0000-0000-0000-000000000002",
      positionId: null,
      fieldType: "URL",
      label: "Project GitHub URL",
      isRequired: true,
      validationJson: {
        showWhen: {
          dependsOnFieldId: parent.id,
          operator: "EQUALS",
          value: "Yes",
        },
      },
    };
    const fields = [parent, child];
    const map = new Map(fields.map((f) => [f.id, f]));

    // When parent is "No", required child is hidden and must not fail validation
    expect(isFieldVisible(child, { [parent.id]: "No" }, map)).toBe(false);
    const noRes = validateFormAnswers(fields, { [parent.id]: "No" });
    expect(noRes.ok).toBe(true);

    // When parent is "Yes", required child is visible and enforced
    expect(isFieldVisible(child, { [parent.id]: "Yes" }, map)).toBe(true);
    const yesMissingRes = validateFormAnswers(fields, { [parent.id]: "Yes" });
    expect(yesMissingRes.ok).toBe(false);
    if (!yesMissingRes.ok) {
      expect(yesMissingRes.fieldErrors[child.id]).toBeDefined();
    }

    const yesValidRes = validateFormAnswers(fields, {
      [parent.id]: "Yes",
      [child.id]: "https://github.com/pesu/club-portal",
    });
    expect(yesValidRes.ok).toBe(true);
  });

  it("handles cycle-safe conditional chains cleanly", () => {
    const f1: FormFieldSpec = {
      id: "f1",
      positionId: null,
      fieldType: "SHORT_TEXT",
      label: "F1",
      isRequired: false,
      validationJson: {
        showWhen: { dependsOnFieldId: "f2", operator: "NOT_EMPTY" },
      },
    };
    const f2: FormFieldSpec = {
      id: "f2",
      positionId: null,
      fieldType: "SHORT_TEXT",
      label: "F2",
      isRequired: false,
      validationJson: {
        showWhen: { dependsOnFieldId: "f1", operator: "NOT_EMPTY" },
      },
    };
    const map = new Map([
      ["f1", f1],
      ["f2", f2],
    ]);
    expect(typeof isFieldVisible(f1, { f1: "x" }, map)).toBe("boolean");
  });

  it("shuffles quiz questions & options deterministically and grades shuffled indices accurately", () => {
    const questions = [
      {
        id: "q1",
        prompt: "Time complexity of binary search?",
        optionsJson: ["O(n)", "O(log n)", "O(1)", "O(n log n)"],
        correctOptionIndex: 1,
        points: 2,
      },
      {
        id: "q2",
        prompt: "HTTP status for Forbidden?",
        optionsJson: ["401", "403", "404"],
        correctOptionIndex: 1,
        points: 3,
      },
    ];

    const seed = computeDrawSeed("app-1", "round-quiz", 1, "secret-1234567890abcdef");
    const planA = buildDeterministicQuizPlan(questions, seed);
    const planB = buildDeterministicQuizPlan([...questions].reverse(), seed);

    expect(planA).toEqual(planB);
    expect(planA.questionOrder).toHaveLength(2);
    expect([...planA.optionShuffleJson.q1].sort()).toEqual([0, 1, 2, 3]);

    // Find which displayed index corresponds to correct original index 1 for q1, and pick wrong for q2
    const q1CorrectDisplayIdx = planA.optionShuffleJson.q1.indexOf(1);
    const q2WrongDisplayIdx = planA.optionShuffleJson.q2.indexOf(0);

    const grade = gradeQuizAttempt(questions, planA.optionShuffleJson, {
      q1: q1CorrectDisplayIdx,
      q2: q2WrongDisplayIdx,
    });
    expect(grade.autoScore).toBe(2);
    expect(grade.maxScore).toBe(5);
    expect(grade.normalizedScoreOutOf10).toBe(4);

    const expiresAt = new Date("2026-12-15T10:30:00Z");
    expect(isAttemptExpired(expiresAt, new Date("2026-12-15T10:30:10Z"))).toBe(
      false,
    );
    expect(isAttemptExpired(expiresAt, new Date("2026-12-15T10:30:20Z"))).toBe(
      true,
    );
  });

  it("prevents rank and permission escalation in custom role validation", () => {
    const viceHeadPerms = new Set<PermissionKey>([
      "club.roles.manage",
      "club.members.manage",
      "drive.manage",
    ]);

    expect(
      validateCustomRolePermissions({
        actorMaxRank: 80,
        actorClubWidePermissions: viceHeadPerms,
        targetRank: 80,
        requestedPermissions: ["drive.manage"],
      }).ok,
    ).toBe(false);

    expect(
      validateCustomRolePermissions({
        actorMaxRank: 100,
        actorClubWidePermissions: viceHeadPerms,
        targetRank: 50,
        requestedPermissions: ["club.ownership.transfer"],
      }).ok,
    ).toBe(false);

    expect(
      validateCustomRolePermissions({
        actorMaxRank: 80,
        actorClubWidePermissions: viceHeadPerms,
        targetRank: 50,
        requestedPermissions: ["audit.view"],
      }).ok,
    ).toBe(false);

    expect(
      validateCustomRolePermissions({
        actorMaxRank: 80,
        actorClubWidePermissions: viceHeadPerms,
        targetRank: 45,
        requestedPermissions: ["drive.manage", "club.members.manage"],
      }).ok,
    ).toBe(true);
  });
});
