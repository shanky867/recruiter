import { describe, expect, it } from "vitest";
import {
  computeDrawSeed,
  drawQuestionSetDeterministic,
  type QuestionBankCandidateItem,
} from "@/lib/recruitment/question-draw";
import {
  generateJitsiRoomUrl,
  parseSlotConflictError,
} from "@/lib/recruitment/jitsi";

function makeBank(): QuestionBankCandidateItem[] {
  return [
    {
      id: "0001-easy-dsa",
      prompt: "Explain Big-O of binary search.",
      referenceAnswer: "O(log n) time, O(1) iterative space.",
      difficulty: "EASY",
      tags: ["dsa", "algorithms"],
      isActive: true,
    },
    {
      id: "0002-easy-react",
      prompt: "What is React key prop used for?",
      referenceAnswer: "Reconciliation identity across list renders.",
      difficulty: "EASY",
      tags: ["react", "frontend"],
      isActive: true,
    },
    {
      id: "0003-easy-inactive",
      prompt: "Retired easy question",
      referenceAnswer: "N/A",
      difficulty: "EASY",
      tags: ["dsa"],
      isActive: false,
    },
    {
      id: "0004-med-dsa",
      prompt: "Detect a cycle in a directed graph.",
      referenceAnswer: "DFS 3-color cycle detection or Kahn's BFS.",
      difficulty: "MEDIUM",
      tags: ["dsa", "graphs"],
      isActive: true,
    },
    {
      id: "0005-med-db",
      prompt: "Explain Postgres B-Tree vs GIST index.",
      referenceAnswer: "B-Tree for sortable equality/range; GIST for overlap.",
      difficulty: "MEDIUM",
      tags: ["postgres", "backend"],
      isActive: true,
    },
    {
      id: "0006-hard-sys",
      prompt: "Design a distributed rate limiter.",
      referenceAnswer: "Token bucket / sliding window counter in Redis.",
      difficulty: "HARD",
      tags: ["system-design", "backend"],
      isActive: true,
    },
  ];
}

describe("Milestone 4 — Deterministic Question Draw, Jitsi & Conflict Parsing", () => {
  it("computes identical HMAC seeds for same tuple and different seeds across versions", () => {
    const s1 = computeDrawSeed("app-1", "round-1", 1, "test-secret-0123456");
    const s1Repeat = computeDrawSeed(
      "app-1",
      "round-1",
      1,
      "test-secret-0123456",
    );
    const s2 = computeDrawSeed("app-1", "round-1", 2, "test-secret-0123456");

    expect(s1).toBe(s1Repeat);
    expect(s1).not.toBe(s2);
    expect(s1).toMatch(/^[0-9a-f]{64}$/);
  });

  it("draws identically regardless of DB input order and excludes inactive questions", () => {
    const bank = makeBank();
    const reversed = [...bank].reverse();
    const seed = computeDrawSeed("app-42", "round-2", 1, "test-secret-0123456");
    const recipe = { easy: 1, medium: 1, hard: 1, tags: [] };

    const drawA = drawQuestionSetDeterministic(bank, recipe, seed);
    const drawB = drawQuestionSetDeterministic(reversed, recipe, seed);

    expect(drawA.shortageWarning).toBeNull();
    expect(drawA.items).toEqual(drawB.items);
    expect(drawA.items).toHaveLength(3);
    expect(drawA.items.some((i) => i.questionId === "0003-easy-inactive")).toBe(
      false,
    );
  });

  it("filters by optional tags and backfills with shortageWarning when difficulty quota falls short", () => {
    const bank = makeBank();
    const seed = computeDrawSeed("app-99", "round-2", 1, "test-secret-0123456");

    // Only 2 active items match tag 'backend' (1 MEDIUM, 1 HARD, 0 EASY)
    const tagFiltered = drawQuestionSetDeterministic(
      bank,
      { easy: 1, medium: 1, hard: 1, tags: ["backend"] },
      seed,
    );
    expect(tagFiltered.items).toHaveLength(2);
    expect(tagFiltered.shortageWarning).toContain("EASY: 0/1");

    // Without tags: 2 EASY, 2 MEDIUM, 1 HARD exist; requesting 2 HARD backfills from EASY/MEDIUM
    const backfill = drawQuestionSetDeterministic(
      bank,
      { easy: 1, medium: 1, hard: 2, tags: [] },
      seed,
    );
    expect(backfill.items).toHaveLength(4);
    expect(backfill.shortageWarning).toContain("HARD: 1/2");
    expect(backfill.shortageWarning).toContain("backfilled");
  });

  it("generates sanitized zero-auth HTTPS Jitsi room URLs", () => {
    const url = generateJitsiRoomUrl("PESU I/O Coding Club!!");
    expect(url).toMatch(/^https:\/\/meet\.jit\.si\/pesu-pesu-i-o-coding-club-[0-9a-f]{12}$/);
  });

  it("parses Postgres 23P01 GIST exclusion errors cleanly", () => {
    expect(
      parseSlotConflictError({
        code: "23P01",
        constraint: "interview_slots_no_interviewer_overlap",
      }),
    ).toContain("Interviewer already has an overlapping");

    expect(
      parseSlotConflictError({
        cause: {
          code: "23P01",
          message:
            'conflicting key value violates exclusion constraint "interview_slots_no_applicant_overlap"',
        },
      }),
    ).toContain("Candidate already has an overlapping");

    expect(parseSlotConflictError(new Error("random db error"))).toBeNull();
  });
});
