let lastTimestamp = -1;
let lastSeq = 0;

/**
 * Generate a monotonic RFC-9562 UUIDv7 string using Web Crypto randomness.
 * Keeps sequential B-tree locality while avoiding enumerable integer IDs.
 */
export function generateUuidV7(): string {
  let now = Date.now();

  if (now <= lastTimestamp) {
    now = lastTimestamp;
    lastSeq = (lastSeq + 1) & 0x0fff;
    if (lastSeq === 0) {
      now = lastTimestamp + 1;
    }
  } else {
    const seqSeed = new Uint8Array(2);
    crypto.getRandomValues(seqSeed);
    lastSeq = ((seqSeed[0] & 0x0f) << 8) | seqSeed[1];
  }

  lastTimestamp = now;

  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  // 48-bit big-endian Unix ms timestamp
  const ts = BigInt(now);
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  // Version 7 (0111) + 12-bit monotonic sequence in rand_a
  bytes[6] = 0x70 | ((lastSeq >> 8) & 0x0f);
  bytes[7] = lastSeq & 0xff;

  // Variant 10xx
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
