import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/admin-auth";

// GET /api/system-status — admin-only. Every integration in this app
// (email, each payment processor) is written to fail silently/gracefully
// rather than crash the app when its API key is missing. That's the
// right call for uptime, but it means a misconfigured integration gives
// zero visible signal — a customer just never gets an email, with no
// error anywhere. This endpoint surfaces that in the admin panel instead
// of leaving it invisible.
export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    email: !!process.env.RESEND_API_KEY,
    stripe: !!process.env.STRIPE_SECRET_KEY,
    paypal: !!(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET),
    flutterwave: !!process.env.FLW_SECRET_KEY,
    wireTransfer: !!(
      process.env.WIRE_BANK_NAME && process.env.WIRE_ACCOUNT_NAME &&
      process.env.WIRE_ACCOUNT_NUMBER && process.env.WIRE_ROUTING_NUMBER
    ),
    appUrl: !!process.env.APP_URL,
    dashboardSecurity: !!process.env.DASHBOARD_TOKEN_SECRET,
    legalReviewed: process.env.LEGAL_REVIEWED === "true",
  });
}
