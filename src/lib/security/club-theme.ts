export const ALLOWED_CLUB_THEME_VARS = [
  "--club-bg",
  "--club-surface",
  "--club-surface-muted",
  "--club-fg",
  "--club-fg-muted",
  "--club-border",
  "--club-accent",
  "--club-accent-fg",
  "--club-radius",
  "--club-font",
  "--club-heading-font",
  "--club-heading-tracking",
  "--club-banner-height",
  "--club-banner-radius",
  "--club-banner-overlay",
  "--club-card-shadow",
] as const;

export type ClubThemeVar = (typeof ALLOWED_CLUB_THEME_VARS)[number];

const ALLOWED_SET = new Set<string>(ALLOWED_CLUB_THEME_VARS);
const FORBIDDEN_VALUE_RE =
  /(?:url\s*\(|@import|expression\s*\(|javascript:|behavior\s*:|-moz-binding|<|>|\{|\}|;|\\)/i;

export const MAX_CUSTOM_THEME_CSS_BYTES = 8192;

export const SAMPLE_CLUB_THEME_CSS = `/*
 * PESU Clubs — Custom Club Page Theme Template
 * ---------------------------------------------
 * Fill in the values below to design your club's public page (/c/your-slug).
 * Only safe --club-* variables are applied (no external URLs or scripts).
 */

/* Light mode colors & style */
.club-theme-scope {
  --club-bg: #fafafa;                 /* Page background color */
  --club-surface: #ffffff;            /* Card background color */
  --club-surface-muted: #f4f4f5;      /* Subtle badge / inner box background */
  --club-fg: #09090b;                 /* Main text color */
  --club-fg-muted: #71717a;           /* Secondary / caption text color */
  --club-border: #e4e4e7;             /* Thin border / divider color */
  --club-accent: #18181b;             /* Buttons, highlights & brand color */
  --club-accent-fg: #fafafa;          /* Text color on top of accent color */
  --club-radius: 14px;                /* Corner roundness (0px = sharp, 24px = pill) */
  --club-font: inherit;               /* Body font style (e.g. Georgia, serif) */
  --club-heading-font: inherit;       /* Title font style */
  --club-heading-tracking: -0.025em;  /* Title spacing (-0.04em tight, 0.04em airy) */
  --club-banner-height: 180px;        /* Hero banner height (120px - 320px) */
  --club-banner-radius: 16px;         /* Hero banner corner roundness */
  --club-banner-overlay: rgba(0, 0, 0, 0.08); /* Subtle tint over banner */
  --club-card-shadow: none;           /* Card shadow (none or 0 8px 30px rgba(0,0,0,0.06)) */
}

/* Dark mode overrides (optional) */
.dark .club-theme-scope {
  --club-bg: #09090b;
  --club-surface: #111113;
  --club-surface-muted: #18181b;
  --club-fg: #fafafa;
  --club-fg-muted: #a1a1aa;
  --club-border: #27272a;
  --club-accent: #fafafa;
  --club-accent-fg: #09090b;
  --club-card-shadow: none;
}
`;

export function buildClubThemeAiPrompt(club: {
  name: string;
  category: string;
  campus: string;
}): string {
  return `You are a friendly brand & UI designer helping a college club customize its public web page on the PESU Clubs portal. The club team may not be technical, so avoid CSS jargon during the interview.

Club context:
- Name: ${club.name}
- Category: ${club.category}
- Campus: ${club.campus}

HOW TO WORK:
1. First, ask me these quick questions in a simple, interactive list (give easy examples/options for each so I can answer fast):
   1) What vibe fits your club? (e.g. minimal & editorial, bold & energetic, warm & artistic, dark & futuristic, playful & friendly)
   2) Pick 1 main brand color (and optionally 1 secondary accent) — or tell me what colors match your logo/posters.
   3) Should the page feel light & airy, dark & moody, or clean in both light and dark mode?
   4) Corner style: sharp/editorial (0–4px), softly rounded (12–16px), or very rounded/pill-like (20–24px)?
   5) Typography mood: modern clean sans-serif, classic serif/literary, or crisp geometric/mono?
   6) Hero banner style: compact (120–160px), balanced (180–220px), or dramatic (260–300px)? Should cards be completely flat or have a soft shadow?
   7) Any real-world brands, magazines, or Instagram pages whose aesthetic you love?
2. Wait for my answers. If anything clashes for readability (low text contrast), gently suggest a better shade.
3. Once I answer, output ONLY the completed CSS block matching the exact template below — do NOT add extra selectors, @import, url(), or unsupported CSS properties. Keep contrast readable (WCAG AA) in both light and dark mode.

TEMPLATE TO FILL IN:
\`\`\`css
${SAMPLE_CLUB_THEME_CSS.trim()}
\`\`\``;
}

export interface ParsedClubTheme {
  ok: boolean;
  error?: string;
  lightVars: Record<string, string>;
  darkVars: Record<string, string>;
  sanitizedCss: string;
}

function stripComments(raw: string): string {
  return raw.replace(/\/\*[\s\S]*?\*\//g, "");
}

function parseDeclarations(
  blockBody: string,
  target: Record<string, string>,
): string | null {
  const parts = blockBody.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
    const val = trimmed.slice(colonIdx + 1).trim();
    if (!ALLOWED_SET.has(key)) {
      continue;
    }
    if (!val || val.length > 120 || FORBIDDEN_VALUE_RE.test(val)) {
      return `Invalid or unsafe value for ${key}.`;
    }
    target[key] = val;
  }
  return null;
}

function serializeVars(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join("\n");
}

/**
 * Strictly parses and reconstructs only allowlisted `--club-*` custom properties
 * scoped to `.club-theme-scope` (light) and `.dark .club-theme-scope` (dark).
 * Prevents CSS injection, XSS, external fetches (`url()`/`@import`), and layout hijacks.
 */
export function parseAndSanitizeClubThemeCss(rawInput: string): ParsedClubTheme {
  const raw = rawInput.trim();
  if (!raw) {
    return { ok: true, lightVars: {}, darkVars: {}, sanitizedCss: "" };
  }

  if (new TextEncoder().encode(raw).length > MAX_CUSTOM_THEME_CSS_BYTES) {
    return {
      ok: false,
      error: `Custom theme CSS must be under ${MAX_CUSTOM_THEME_CSS_BYTES / 1024} KB.`,
      lightVars: {},
      darkVars: {},
      sanitizedCss: "",
    };
  }

  const cleaned = stripComments(raw);
  if (/@import|url\s*\(|expression\s*\(|javascript:|<|>/i.test(cleaned)) {
    return {
      ok: false,
      error: "Custom CSS cannot include @import, url(), scripts, or HTML tags.",
      lightVars: {},
      darkVars: {},
      sanitizedCss: "",
    };
  }

  const lightVars: Record<string, string> = {};
  const darkVars: Record<string, string> = {};

  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let matchedAnyBlock = false;
  let match: RegExpExecArray | null;

  while ((match = blockRe.exec(cleaned)) !== null) {
    matchedAnyBlock = true;
    const selector = match[1].trim().toLowerCase();
    const body = match[2];
    const isDark =
      selector.includes(".dark") ||
      selector.includes('data-theme="dark"') ||
      selector.includes("data-theme='dark'");
    const err = parseDeclarations(body, isDark ? darkVars : lightVars);
    if (err) {
      return { ok: false, error: err, lightVars: {}, darkVars: {}, sanitizedCss: "" };
    }
  }

  // Also allow bare `--club-*: value;` lines pasted without selectors.
  if (!matchedAnyBlock) {
    const err = parseDeclarations(cleaned, lightVars);
    if (err) {
      return { ok: false, error: err, lightVars: {}, darkVars: {}, sanitizedCss: "" };
    }
  }

  const blocks: string[] = [];
  if (Object.keys(lightVars).length > 0) {
    blocks.push(`.club-theme-scope {\n${serializeVars(lightVars)}\n}`);
  }
  if (Object.keys(darkVars).length > 0) {
    blocks.push(`.dark .club-theme-scope {\n${serializeVars(darkVars)}\n}`);
  }

  return {
    ok: true,
    lightVars,
    darkVars,
    sanitizedCss: blocks.join("\n\n"),
  };
}
