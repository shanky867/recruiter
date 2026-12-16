import type { FormFieldValidation } from "@/db/schema/forms";

export interface ConditionalFieldSpec {
  id: string;
  validationJson?: FormFieldValidation | null;
}

function evaluateCondition(
  actual: unknown,
  operator: "EQUALS" | "NOT_EQUALS" | "INCLUDES" | "NOT_EMPTY",
  expected?: string,
): boolean {
  const target = (expected ?? "").trim().toLowerCase();

  if (operator === "NOT_EMPTY") {
    if (Array.isArray(actual)) return actual.length > 0;
    if (actual === null || actual === undefined) return false;
    return String(actual).trim().length > 0;
  }

  if (Array.isArray(actual)) {
    const normalized = actual.map((v) => String(v).trim().toLowerCase());
    if (operator === "EQUALS" || operator === "INCLUDES") {
      return normalized.includes(target);
    }
    if (operator === "NOT_EQUALS") {
      return !normalized.includes(target);
    }
  }

  const str =
    actual === null || actual === undefined
      ? ""
      : String(actual).trim().toLowerCase();

  if (operator === "EQUALS") return str === target;
  if (operator === "NOT_EQUALS") return str !== target;
  if (operator === "INCLUDES") return target.length > 0 && str.includes(target);
  return true;
}

/**
 * Cycle-safe conditional visibility evaluator.
 * If a parent field is itself hidden, child fields conditioned on it are also hidden.
 */
export function isFieldVisible(
  field: ConditionalFieldSpec,
  answers: Record<string, unknown>,
  fieldMap: Map<string, ConditionalFieldSpec>,
  visited: Set<string> = new Set(),
): boolean {
  const cond = field.validationJson?.showWhen;
  if (!cond || !cond.dependsOnFieldId) return true;
  if (cond.dependsOnFieldId === field.id) return true;
  if (visited.has(field.id)) return true;

  const parent = fieldMap.get(cond.dependsOnFieldId);
  if (!parent) return true;

  const nextVisited = new Set(visited);
  nextVisited.add(field.id);

  if (!isFieldVisible(parent, answers, fieldMap, nextVisited)) {
    return false;
  }

  return evaluateCondition(answers[parent.id], cond.operator, cond.value);
}

export function getVisibleFields<T extends ConditionalFieldSpec>(
  fields: readonly T[],
  answers: Record<string, unknown>,
): T[] {
  const fieldMap = new Map<string, ConditionalFieldSpec>();
  for (const f of fields) {
    fieldMap.set(f.id, f);
  }
  return fields.filter((f) => isFieldVisible(f, answers, fieldMap));
}
