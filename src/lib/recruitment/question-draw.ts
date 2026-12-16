import { createHmac } from "node:crypto";
import type {
  DrawnQuestionSnapshotItem,
  QuestionRecipe,
} from "@/db/schema/recruitment";

export interface QuestionBankCandidateItem {
  id: string;
  prompt: string;
  referenceAnswer: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  tags: string[];
  isActive: boolean;
}

export interface QuestionDrawResult {
  items: DrawnQuestionSnapshotItem[];
  shortageWarning: string | null;
}

const DEFAULT_FALLBACK_SEED_SECRET = "dev-insecure-question-seed-secret";

function getQuestionSeedSecret(secretOverride?: string): string {
  if (secretOverride && secretOverride.length > 0) {
    return secretOverride;
  }
  const envSecret = process.env.QUESTION_SEED_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "QUESTION_SEED_SECRET must be configured in production (min 16 chars)"
    );
  }
  return DEFAULT_FALLBACK_SEED_SECRET;
}

export function computeDrawSeed(
  applicationId: string,
  roundId: string,
  drawVersion: number,
  secretOverride?: string
): string {
  const secret = getQuestionSeedSecret(secretOverride);
  return createHmac("sha256", secret)
    .update(`${applicationId}:${roundId}:v${drawVersion}`)
    .digest("hex");
}

/**
 * Deterministic 32-bit PRNG (Mulberry32) seeded from the leading 8 hex chars
 * of the SHA-256 HMAC digest.
 */
export function mulberry32(seedHex: string): () => number {
  let state = Number.parseInt(seedHex.slice(0, 8), 16) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function toSnapshotItem(
  item: QuestionBankCandidateItem
): DrawnQuestionSnapshotItem {
  return {
    questionId: item.id,
    prompt: item.prompt,
    referenceAnswer: item.referenceAnswer,
    difficulty: item.difficulty,
    tags: item.tags,
  };
}

export function drawQuestionSetDeterministic(
  bankItems: QuestionBankCandidateItem[],
  recipe: QuestionRecipe,
  seedHex: string
): QuestionDrawResult {
  const requiredTags = (recipe.tags ?? [])
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);

  const eligible = bankItems
    .filter((item) => item.isActive)
    .filter((item) => {
      if (requiredTags.length === 0) return true;
      const itemTags = new Set(item.tags.map((t) => t.trim().toLowerCase()));
      return requiredTags.some((tag) => itemTags.has(tag));
    })
    // Deterministic pre-shuffle ordering independent of DB physical scan order
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const rng = mulberry32(seedHex);
  const picked: QuestionBankCandidateItem[] = [];
  const pickedIds = new Set<string>();
  const shortages: string[] = [];

  const quotas: Array<{
    difficulty: "EASY" | "MEDIUM" | "HARD";
    count: number;
  }> = [
    { difficulty: "EASY", count: Math.max(0, recipe.easy || 0) },
    { difficulty: "MEDIUM", count: Math.max(0, recipe.medium || 0) },
    { difficulty: "HARD", count: Math.max(0, recipe.hard || 0) },
  ];

  for (const quota of quotas) {
    if (quota.count === 0) continue;
    const pool = deterministicShuffle(
      eligible.filter((item) => item.difficulty === quota.difficulty),
      rng
    );
    const chosen = pool.slice(0, quota.count);
    for (const item of chosen) {
      picked.push(item);
      pickedIds.add(item.id);
    }
    if (chosen.length < quota.count) {
      shortages.push(`${quota.difficulty}: ${chosen.length}/${quota.count}`);
    }
  }

  const targetTotal = quotas.reduce((sum, q) => sum + q.count, 0);
  if (picked.length < targetTotal) {
    const remainingNeeded = targetTotal - picked.length;
    const remainingPool = deterministicShuffle(
      eligible.filter((item) => !pickedIds.has(item.id)),
      rng
    );
    const fallback = remainingPool.slice(0, remainingNeeded);
    for (const item of fallback) {
      picked.push(item);
      pickedIds.add(item.id);
    }
  }

  let shortageWarning: string | null = null;
  if (shortages.length > 0) {
    shortageWarning =
      picked.length < targetTotal
        ? `Question bank shortage (${shortages.join(", ")}). Drawn ${picked.length}/${targetTotal} matching questions.`
        : `Recipe difficulty shortage (${shortages.join(", ")}); backfilled to ${targetTotal} questions from other difficulties.`;
  }

  return {
    items: picked.map(toSnapshotItem),
    shortageWarning,
  };
}
