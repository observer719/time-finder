import { SLUG_LENGTH } from "@timefinder/shared";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Unbiased random base62 string of `len` characters. */
export function randomBase62(len: number): string {
  let out = "";
  while (out.length < len) {
    for (const b of randomBytes(len * 2)) {
      if (b < 248) out += B62[b % 62]; // 248 = 62 * 4, rejects the biased tail
      if (out.length === len) break;
    }
  }
  return out;
}

/** Public plan slug: 16 base62 characters ≈ 95 bits (SLUG_LENGTH), so links cannot be guessed or listed. */
export const newSlug = () => randomBase62(SLUG_LENGTH);
/** 22 base62 characters ≈ 131 bits: admin secret, device token, edit token. */
export const newSecret = () => randomBase62(22);
export const newId = () => randomBase62(16);

export function sha256(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

/** Constant-time comparison of two hex digests (or any equal-length strings). */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

/** Compare a presented secret with a stored SHA-256 hash in constant time. */
export function matchesHash(presented: string | null | undefined, storedHash: string): boolean {
  if (!presented) return false;
  return safeEqual(sha256(presented), storedHash);
}

export function hmac(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}
