import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export class RateLimitError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super("Too many requests. Please try again later.");
  }
}

function clientKey(req: NextRequest, scope: string, windowMs: number): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || req.headers.get("x-real-ip") || "unknown";
  const salt = process.env.RATE_LIMIT_SALT || process.env.ADMIN_SESSION_SECRET || "lotrunner-development";
  const identity = createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 24);
  const window = Math.floor(Date.now() / windowMs);
  return `${scope}:${identity}:${window}`;
}

export async function enforceRateLimit(
  req: NextRequest,
  scope: string,
  { limit, windowMs }: { limit: number; windowMs: number }
) {
  const key = clientKey(req, scope, windowMs);
  const expiresAt = new Date((Math.floor(Date.now() / windowMs) + 1) * windowMs);
  const bucket = await prisma.rateLimitBucket.upsert({
    where: { key },
    create: { key, count: 1, expiresAt },
    update: { count: { increment: 1 } },
  });

  if (Math.random() < 0.02) {
    void prisma.rateLimitBucket.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => undefined);
  }

  if (bucket.count > limit) {
    throw new RateLimitError(Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000)));
  }
}
