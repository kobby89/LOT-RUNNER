import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { calculateQuoteCents } from "@/lib/fee";
import { sendQuoteReadyEmail, sendWonEmail, sendReadyForPickupEmail } from "@/lib/email";
import { isAdminRequest } from "@/lib/admin-auth";
import { getAppUrl } from "@/lib/app-url";
import { dollarsToCents, percentToBps } from "@/lib/money";
import { adminRequestView, customerRequestView } from "@/lib/request-view";
import { createDashboardAccess, decryptDashboardToken, hasDashboardAccess } from "@/lib/request-access";
import { canTransition, isStatusChange } from "@/lib/status";
import { readJson, RequestBodyError } from "@/lib/http";
import { vehicleOptionsFromJson } from "@/lib/vehicle-option";
import { PaymentVerificationError } from "@/lib/payment-integrity";

// GET /api/requests/:id — powers the customer-facing dashboard/tracker page.
// Deliberately returns only what a customer should see about their own request.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const request = await prisma.request.findUnique({
    where: { id },
    include: { statusEvents: { orderBy: { createdAt: "asc" } } },
  });

  const token = req.headers.get("x-dashboard-token") || req.nextUrl.searchParams.get("token");
  if (!request || !hasDashboardAccess(request.accessTokenHash, token)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json(
    { request: customerRequestView(request) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

const VehicleOptionSchema = z.object({
  id: z.string().min(1).max(100),
  label: z.string().trim().min(1).max(150),
  lotNumber: z.string().trim().max(100).optional(),
  price: z.number().nonnegative().max(100_000_000).optional(),
  description: z.string().trim().max(1_000).optional(),
  imageUrl: z.union([z.string().url().refine((url) => new URL(url).protocol === "https:", "Photo URL must use HTTPS."), z.literal("")]).optional(),
});

const UpdateSchema = z.object({
  status: z
    .enum([
      "SUBMITTED",
      "QUOTE_SENT",
      "QUOTE_APPROVED",
      "DEPOSIT_RECEIVED",
      "BIDDING_LIVE",
      "WON",
      "LOST",
      "INVOICED",
      "READY_FOR_PICKUP",
      "CANCELLED",
    ])
    .optional(),
  quotedHammer: z.number().nonnegative().optional(),
  quotedAuctionFees: z.number().nonnegative().optional(),
  feePercent: z.number().min(0).max(1).optional(),
  note: z.string().trim().max(500).optional(),
  vehicleOptions: z.array(VehicleOptionSchema).max(20).optional(),
});

// PATCH /api/requests/:id — admin logs a real quote or moves the status
// forward as they work the auction on the customer's behalf.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const existing = await prisma.request.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { status, quotedHammer, quotedAuctionFees, feePercent, note, vehicleOptions } = parsed.data;

  if (status && !canTransition(existing.status, status)) {
    return NextResponse.json(
      { error: `Invalid status transition from ${existing.status} to ${status}.` },
      { status: 409 }
    );
  }

  // Recompute the quoted total any time the underlying numbers change,
  // so quotedTotal never goes stale relative to what's shown on the invoice.
  const hammerCents = quotedHammer == null
    ? existing.quotedHammerCents
    : dollarsToCents(quotedHammer, "hammer price");
  const auctionFeesCents = quotedAuctionFees == null
    ? existing.quotedAuctionFeesCents
    : dollarsToCents(quotedAuctionFees, "auction fees");
  const feeBps = feePercent == null ? existing.feeBps : percentToBps(feePercent);
  const quoteInputChanged =
    hammerCents !== existing.quotedHammerCents ||
    auctionFeesCents !== existing.quotedAuctionFeesCents ||
    feeBps !== existing.feeBps;
  if (quoteInputChanged && ["DEPOSIT_RECEIVED", "BIDDING_LIVE", "WON", "LOST", "INVOICED", "READY_FOR_PICKUP"].includes(existing.status)) {
    return NextResponse.json({ error: "The quote is locked after a deposit is received." }, { status: 409 });
  }
  if (quoteInputChanged && existing.status === "QUOTE_APPROVED" && status !== "QUOTE_SENT") {
    return NextResponse.json(
      { error: "Changing an approved quote requires moving it back to QUOTE_SENT for customer re-approval." },
      { status: 409 }
    );
  }

  if (vehicleOptions !== undefined && existing.status !== "SUBMITTED") {
    return NextResponse.json({ error: "Vehicle options are locked once a quote is issued." }, { status: 409 });
  }

  const finalVehicleOptions = vehicleOptions ?? vehicleOptionsFromJson(existing.vehicleOptions);
  const selectedOptionId = finalVehicleOptions.some((option) => option.id === existing.selectedOptionId)
    ? existing.selectedOptionId
    : null;

  const quotedTotalCents =
    hammerCents != null && auctionFeesCents != null
      ? calculateQuoteCents({ hammerCents, auctionFeesCents, feeBps }).totalCents
      : existing.quotedTotalCents;

  if ((status === "QUOTE_SENT" || status === "QUOTE_APPROVED") && quotedTotalCents == null) {
    return NextResponse.json({ error: "A complete quote is required before sending or approving it." }, { status: 409 });
  }
  if ((status === "QUOTE_SENT" || status === "QUOTE_APPROVED") && finalVehicleOptions.length > 0 && !selectedOptionId) {
    return NextResponse.json({ error: "The customer must select a vehicle before its quote is issued." }, { status: 409 });
  }

  const statusChanged = isStatusChange(existing.status, status);
  const access = existing.accessTokenHash && existing.accessTokenCiphertext ? null : createDashboardAccess();

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      if (statusChanged && status === "DEPOSIT_RECEIVED") {
        const confirmed = await tx.payment.updateMany({
          where: { requestId: id, provider: "WIRE", status: "PENDING" },
          data: { status: "COMPLETED", completedAt: new Date() },
        });
        if (confirmed.count !== 1) {
          throw new PaymentVerificationError("A pending wire notification is required for manual deposit confirmation.");
        }
      }
      const saved = await tx.request.update({
        where: { id },
        data: {
          status: statusChanged ? status : existing.status,
          ...(access ? { accessTokenHash: access.hash, accessTokenCiphertext: access.ciphertext } : {}),
          quotedHammerCents: hammerCents,
          quotedAuctionFeesCents: auctionFeesCents,
          feeBps,
          quotedTotalCents,
          ...(vehicleOptions !== undefined ? { vehicleOptions } : {}),
          ...(vehicleOptions !== undefined ? { selectedOptionId } : {}),
          ...(statusChanged ? { statusEvents: { create: { status, note } } } : {}),
        },
      });
      return saved;
    });
  } catch (err) {
    if (err instanceof PaymentVerificationError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("Failed to update request:", err);
    return NextResponse.json({ error: "Failed to save changes. Check server logs." }, { status: 500 });
  }

  let dashboardUrl: string | null = null;
  try {
    const token = decryptDashboardToken(updated.accessTokenCiphertext);
    dashboardUrl = `${getAppUrl(req)}/dashboard/${updated.id}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  } catch (error) {
    console.error("APP_URL is not configured; status email skipped:", error);
  }

  if (dashboardUrl && statusChanged && status === "QUOTE_SENT" && updated.quotedTotalCents) {
    await sendQuoteReadyEmail(updated.contactEmail, updated.customerName, dashboardUrl, updated.quotedTotalCents);
  }
  if (dashboardUrl && statusChanged && status === "WON" && updated.quotedHammerCents) {
    await sendWonEmail(updated.contactEmail, updated.customerName, dashboardUrl, updated.quotedHammerCents);
  }
  if (dashboardUrl && statusChanged && status === "READY_FOR_PICKUP") {
    await sendReadyForPickupEmail(updated.contactEmail, updated.customerName, dashboardUrl);
  }

  return NextResponse.json({ request: adminRequestView(updated) });
}
