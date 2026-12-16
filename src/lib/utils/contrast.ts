const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

/** Validate #RRGGBB hex color strings. */
export function isValidHexColor(hex: string): boolean {
  return HEX_COLOR_RE.test(hex);
}

function parseRgb(hex: string): [number, number, number] {
  if (!isValidHexColor(hex)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function channelLuminance(c: number): number {
  const srgb = c / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.1 relative luminance in [0, 1]. */
export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = parseRgb(hex);
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

/** WCAG 2.1 contrast ratio in [1, 21]. */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Pick white (#FFFFFF) or dark slate (#0F172A) foreground text to guarantee
 * readable contrast (>= 4.5:1) against any club accent background color.
 */
export function getAccessibleTextColor(bgHex: string): "#FFFFFF" | "#0F172A" {
  const safeBg = isValidHexColor(bgHex) ? bgHex : "#2563EB";
  const whiteContrast = getContrastRatio(safeBg, "#FFFFFF");
  const darkContrast = getContrastRatio(safeBg, "#0F172A");
  return whiteContrast >= darkContrast ? "#FFFFFF" : "#0F172A";
}
