"use client";

import type { ClubMediaKind } from "./media";

const MEDIA_DIMENSIONS: Record<
  ClubMediaKind,
  { maxWidth: number; maxHeight: number; maxBytes: number }
> = {
  logo: { maxWidth: 512, maxHeight: 512, maxBytes: 500 * 1024 },
  banner: { maxWidth: 1600, maxHeight: 480, maxBytes: 800 * 1024 },
};

/**
 * Browser-native `<canvas>` WebP compressor (zero extra libraries) keeping club
 * assets comfortably inside Supabase Storage's 1 GB free tier.
 */
export async function compressClubImage(
  file: File,
  kind: ClubMediaKind,
): Promise<{ blob: Blob; kb: number }> {
  const limits = MEDIA_DIMENSIONS[kind];
  const bitmap = await createImageBitmap(file);

  const scale = Math.min(
    1,
    limits.maxWidth / bitmap.width,
    limits.maxHeight / bitmap.height,
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Unable to initialize canvas compressor");
  }

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  for (const quality of [0.85, 0.72, 0.58, 0.45]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality),
    );
    if (blob && blob.size <= limits.maxBytes) {
      return { blob, kb: Math.max(1, Math.round(blob.size / 1024)) };
    }
  }

  throw new Error(
    `Compressed ${kind} still exceeds ${Math.round(limits.maxBytes / 1024)} KB. Try a simpler image.`,
  );
}
