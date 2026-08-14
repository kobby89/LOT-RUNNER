import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

function encryptionKey(): Buffer {
  const secret = process.env.DASHBOARD_TOKEN_SECRET;
  if (!secret || secret.length < 32) throw new Error("DASHBOARD_TOKEN_SECRET must contain at least 32 characters.");
  return createHash("sha256").update(secret).digest();
}

export function createDashboardAccess() {
  const token = randomBytes(32).toString("base64url");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const ciphertext = Buffer.concat([iv, tag, encrypted]).toString("base64url");
  return { token, hash: hashDashboardToken(token), ciphertext };
}

export function decryptDashboardToken(ciphertext?: string | null): string | null {
  if (!ciphertext) return null;
  try {
    const packed = Buffer.from(ciphertext, "base64url");
    const iv = packed.subarray(0, 12);
    const tag = packed.subarray(12, 28);
    const encrypted = packed.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function hashDashboardToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function hasDashboardAccess(storedHash: string | null, token?: string | null): boolean {
  if (!storedHash) return false;
  if (!token) return false;
  const actual = Buffer.from(hashDashboardToken(token), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
