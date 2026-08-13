import type { NextRequest } from "next/server";

export function getAppUrl(req?: NextRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    const url = new URL(configured);
    if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
      throw new Error("APP_URL must use HTTPS in production.");
    }
    return url.origin;
  }

  if (process.env.NODE_ENV !== "production" && req) return req.nextUrl.origin;
  throw new Error("APP_URL is not configured.");
}
