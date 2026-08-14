import { NextResponse } from "next/server";
import { RateLimitError } from "@/lib/rate-limit";

export function rateLimitResponse(error: unknown) {
  if (!(error instanceof RateLimitError)) return null;
  return NextResponse.json(
    { error: error.message },
    { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } }
  );
}
