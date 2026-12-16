import crypto from "node:crypto";

export interface ImpersonationPayload {
  realActorId: string;
  targetUserId: string;
  exp: number;
  jti: string;
}

export function getImpersonationCookieName(): string {
  return process.env.NODE_ENV === "production" ? "__Host-imp" : "imp_session";
}

function getSecret(): string {
  const secret = process.env.IMPERSONATION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("IMPERSONATION_SECRET must be at least 32 characters");
  }
  return secret;
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

/** Sign a short-lived (default 30m) Super-Admin impersonation token. */
export function signImpersonationToken(
  input: {
    realActorId: string;
    targetUserId: string;
    ttlSeconds?: number;
    nowSeconds?: number;
  },
  secretOverride?: string,
): string {
  const secret = secretOverride ?? getSecret();
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = input.ttlSeconds ?? 1800;

  const payload: ImpersonationPayload = {
    realActorId: input.realActorId,
    targetUserId: input.targetUserId,
    exp: now + ttl,
    jti: crypto.randomUUID(),
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

/** Verify signature & expiration in constant time; returns null on any mismatch. */
export function verifyImpersonationToken(
  token: string,
  options?: { nowSeconds?: number; secretOverride?: string },
): ImpersonationPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return null;

    const secret = options?.secretOverride ?? getSecret();
    const expectedSig = signPayload(encoded, secret);

    const providedBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (providedBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as Partial<ImpersonationPayload>;

    if (
      typeof parsed.realActorId !== "string" ||
      typeof parsed.targetUserId !== "string" ||
      typeof parsed.exp !== "number" ||
      typeof parsed.jti !== "string"
    ) {
      return null;
    }

    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (parsed.exp <= now) return null;

    return parsed as ImpersonationPayload;
  } catch {
    return null;
  }
}
