import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_SESSION_COOKIE, adminCookieOptions, createAdminSession, verifyAdminPassword } from "@/lib/admin-auth";
import { rateLimitResponse } from "@/lib/api-errors";
import { readJson, RequestBodyError } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";

const LoginSchema = z.object({ token: z.string().min(1).max(500) });

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, "admin-login", { limit: 8, windowMs: 15 * 60_000 });
    const parsed = LoginSchema.safeParse(await readJson(req, 2_000));
    if (!parsed.success || !verifyAdminPassword(parsed.data.token)) {
      return NextResponse.json({ error: "Invalid admin credentials." }, { status: 401 });
    }

    const response = NextResponse.json({ authenticated: true });
    response.cookies.set(ADMIN_SESSION_COOKIE, createAdminSession(), adminCookieOptions);
    return response;
  } catch (error) {
    const limited = rateLimitResponse(error);
    if (limited) return limited;
    if (error instanceof RequestBodyError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Admin login failed:", error);
    return NextResponse.json({ error: "Unable to sign in." }, { status: 500 });
  }
}
