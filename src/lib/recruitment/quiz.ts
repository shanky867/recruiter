import { mulberry32 } from "./question-draw";

export interface QuizQuestionBankRow {
  id: string;
  prompt: string;
  optionsJson: string[];
  correctOptionIndex: number;
  points: number;
}

export interface QuizPlan {
  questionOrder: string[];
  optionShuffleJson: Record<string, number[]>;
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Produce deterministic question order & per-question displayed->original option
 * index permutations so candidates cannot share "Option B" answers.
 */
export function buildDeterministicQuizPlan(
  questions: readonly QuizQuestionBankRow[],
  seedHex: string,
): QuizPlan {
  const sorted = [...questions].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const rng = mulberry32(seedHex);
  const shuffled = shuffleWithRng(sorted, rng);

  const optionShuffleJson: Record<string, number[]> = {};
  for (const q of shuffled) {
    const indices = q.optionsJson.map((_, idx) => idx);
    optionShuffleJson[q.id] = shuffleWithRng(indices, rng);
  }

  return {
    questionOrder: shuffled.map((q) => q.id),
    optionShuffleJson,
  };
}

export interface QuizGradeSummary {
  autoScore: number;
  maxScore: number;
  normalizedScoreOutOf10: number;
}

/**
 * Grade submitted displayed-option indices against original `correctOptionIndex`
 * using the locked `optionShuffleJson` permutation.
 */
export function gradeQuizAttempt(
  questions: readonly QuizQuestionBankRow[],
  optionShuffleJson: Record<string, number[]>,
  answersJson: Record<string, number>,
): QuizGradeSummary {
  let autoScore = 0;
  let maxScore = 0;

  for (const q of questions) {
    maxScore += q.points;
    const chosenDisplayIdx = answersJson[q.id];
    if (typeof chosenDisplayIdx !== "number" || !Number.isInteger(chosenDisplayIdx)) {
      continue;
    }
    const perm = optionShuffleJson[q.id];
    const originalIdx = perm ? perm[chosenDisplayIdx] : chosenDisplayIdx;
    if (originalIdx === q.correctOptionIndex) {
      autoScore += q.points;
    }
  }

  const normalizedScoreOutOf10 =
    maxScore > 0
      ? Math.max(1, Math.min(10, Math.round((autoScore / maxScore) * 10)))
      : 1;

  return { autoScore, maxScore, normalizedScoreOutOf10 };
}

export function isAttemptExpired(
  expiresAt: Date,
  now: Date,
  graceSeconds = 15,
): boolean {
  return now.getTime() > expiresAt.getTime() + graceSeconds * 1000;
}
