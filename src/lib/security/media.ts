export type AllowedImageMime = "image/webp" | "image/png" | "image/jpeg";
export type ClubMediaKind = "logo" | "banner";

export const CLUB_MEDIA_MAX_BYTES: Record<ClubMediaKind, number> = {
  logo: 500 * 1024,
  banner: 800 * 1024,
};

/** Inspect leading magic bytes rather than trusting client Content-Type headers. */
export function detectImageMimeFromMagicBytes(
  buf: Uint8Array,
): AllowedImageMime | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function validateClubMediaBuffer(
  buf: Uint8Array,
  kind: ClubMediaKind,
): { ok: true; mime: AllowedImageMime } | { ok: false; error: string } {
  const maxBytes = CLUB_MEDIA_MAX_BYTES[kind];
  if (buf.byteLength === 0) {
    return { ok: false, error: "Image file is empty." };
  }
  if (buf.byteLength > maxBytes) {
    return {
      ok: false,
      error: `${kind === "logo" ? "Logo" : "Banner"} exceeds ${Math.round(maxBytes / 1024)} KB limit.`,
    };
  }
  const mime = detectImageMimeFromMagicBytes(buf);
  if (!mime) {
    return {
      ok: false,
      error: "Unsupported file format. Only WebP, PNG, or JPEG images are allowed.",
    };
  }
  return { ok: true, mime };
}
