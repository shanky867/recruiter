import type {
  FormFieldOptions,
  FormFieldType,
  FormFieldValidation,
} from "@/db/schema/forms";
import { isFieldVisible } from "@/lib/recruitment/form-branching";
import { httpsUrlSchema } from "@/lib/security/validators";

export interface FormFieldSpec {
  id: string;
  positionId: string | null;
  fieldType: FormFieldType;
  label: string;
  helpText?: string | null;
  isRequired: boolean;
  optionsJson?: FormFieldOptions | null;
  validationJson?: FormFieldValidation | null;
}

export type FormAnswerValidationResult =
  | { ok: true; sanitized: Record<string, unknown> }
  | { ok: false; fieldErrors: Record<string, string> };

/**
 * Validate and sanitize submitted answers across all 8 Phase 1A field types (`DEC-024`).
 */
export function validateFormAnswers(
  fields: readonly FormFieldSpec[],
  rawAnswers: Record<string, unknown>,
  options?: { allowPartialDraft?: boolean },
): FormAnswerValidationResult {
  const sanitized: Record<string, unknown> = {};
  const fieldErrors: Record<string, string> = {};
  const partial = options?.allowPartialDraft ?? false;
  const fieldMap = new Map(fields.map((f) => [f.id, f]));

  for (const field of fields) {
    if (!isFieldVisible(field, rawAnswers, fieldMap)) {
      continue;
    }
    const raw = rawAnswers[field.id];
    const choices = field.optionsJson?.choices ?? [];

    if (field.fieldType === "CHECKBOXES") {
      const arr = Array.isArray(raw)
        ? raw.filter((v): v is string => typeof v === "string" && v.trim() !== "")
        : [];
      if (!partial && field.isRequired && arr.length === 0) {
        fieldErrors[field.id] = `${field.label} is required.`;
        continue;
      }
      if (choices.length > 0 && arr.some((item) => !choices.includes(item))) {
        fieldErrors[field.id] = `Invalid selection in ${field.label}.`;
        continue;
      }
      sanitized[field.id] = arr;
      continue;
    }

    if (field.fieldType === "LINEAR_SCALE") {
      if (raw === undefined || raw === null || raw === "") {
        if (!partial && field.isRequired) {
          fieldErrors[field.id] = `${field.label} is required.`;
        }
        continue;
      }
      const num = Number(raw);
      const min = field.optionsJson?.scaleMin ?? 1;
      const max = field.optionsJson?.scaleMax ?? 5;
      if (!Number.isInteger(num) || num < min || num > max) {
        fieldErrors[field.id] = `${field.label} must be between ${min} and ${max}.`;
        continue;
      }
      sanitized[field.id] = num;
      continue;
    }

    const str = typeof raw === "string" ? raw.trim() : "";
    if (!str) {
      if (!partial && field.isRequired) {
        fieldErrors[field.id] = `${field.label} is required.`;
      } else {
        sanitized[field.id] = "";
      }
      continue;
    }

    if (field.fieldType === "URL") {
      const check = httpsUrlSchema.safeParse(str);
      if (!check.success) {
        fieldErrors[field.id] = `${field.label} must be a valid https:// URL.`;
        continue;
      }
      sanitized[field.id] = check.data;
      continue;
    }

    if (field.fieldType === "MCQ" || field.fieldType === "DROPDOWN") {
      if (choices.length > 0 && !choices.includes(str)) {
        fieldErrors[field.id] = `Invalid option selected for ${field.label}.`;
        continue;
      }
      sanitized[field.id] = str;
      continue;
    }

    if (field.fieldType === "DATETIME") {
      const parsedDate = Date.parse(str);
      if (Number.isNaN(parsedDate)) {
        fieldErrors[field.id] = `${field.label} must be a valid date/time.`;
        continue;
      }
      sanitized[field.id] = str;
      continue;
    }

    // SHORT_TEXT / PARAGRAPH
    const minLen = field.validationJson?.minLength;
    const maxLen = field.validationJson?.maxLength ?? 5000;
    if (!partial && minLen && str.length < minLen) {
      fieldErrors[field.id] = `${field.label} must be at least ${minLen} characters.`;
      continue;
    }
    if (str.length > maxLen) {
      fieldErrors[field.id] = `${field.label} must be at most ${maxLen} characters.`;
      continue;
    }
    sanitized[field.id] = str;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }
  return { ok: true, sanitized };
}
