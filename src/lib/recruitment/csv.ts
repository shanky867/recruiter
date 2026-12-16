const FORMULA_TRIGGER_RE = /^[\s]*[=+\-@\t\r]|^[\t\r]/;

/**
 * Neutralize spreadsheet formula-injection payloads (`=`, `+`, `-`, `@`, tab, CR)
 * and wrap cells according to RFC 4180 CSV rules.
 */
export function neutralizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";

  let raw: string;
  if (Array.isArray(value)) {
    raw = value.map((item) => String(item ?? "")).join("; ");
  } else if (value instanceof Date) {
    raw = value.toISOString();
  } else if (typeof value === "object") {
    raw = JSON.stringify(value);
  } else {
    raw = String(value);
  }

  if (raw.length > 0 && FORMULA_TRIGGER_RE.test(raw)) {
    raw = `'${raw}`;
  }

  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildCsvString(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
): string {
  const headerLine = headers.map((h) => neutralizeCsvCell(h)).join(",");
  const bodyLines = rows.map((row) =>
    row.map((cell) => neutralizeCsvCell(cell)).join(","),
  );
  return [headerLine, ...bodyLines].join("\r\n");
}
