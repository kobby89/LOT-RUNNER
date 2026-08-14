import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getStripe, depositAmountCents, DEPOSIT_PERCENT } from "@/lib/stripe";
import { getAppUrl } from "@/lib/app-url";
import { rateLimitResponse } from "@/lib/api-errors";
import { readJson, RequestBodyError } from "@/lib/http";
import { createPendingPayment, failPayment, PaymentVerificationError, requireDepositReady } from "@/lib/payment-integrity";
import { enforceRateLimit } from "@/lib/rate-limit";
import { decryptDashboardToken, hasDashboardAccess } from "@/lib/request-access";

const CheckoutSchema = z.object({ requestId: z.string().cuid() });

export async function POST(req: NextRequest) {
  let paymentId: string | null = null;
  try {
    await enforceRateLimit(req, "stripe-checkout", { limit: 10, windowMs: 15 * 60_000 });
    const parsed = CheckoutSchema.safeParse(await readJson(req, 2_000));
    if (!parsed.success) return NextResponse.json({ error: "Invalid requestId" }, { status: 400 });

    const request = await prisma.request.findUnique({ where: { id: parsed.data.requestId } });
    if (!request || !hasDashboardAccess(request.accessTokenHash, req.headers.get("x-dashboard-token"))) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    requireDepositReady(request);

    const amount = depositAmountCents(request.quotedTotalCents!);
    const payment = await createPendingPayment({
      requestId: request.id,
      provider: "STRIPE",
      amountMinor: amount,
      currency: "USD",
      usdEquivalentCents: amount,
    });
    paymentId = payment.id;

    const appUrl = getAppUrl(req);
    const token = decryptDashboardToken(request.accessTokenCiphertext);
    const dashboardUrl = `${appUrl}/dashboard/${request.id}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
    const separator = dashboardUrl.includes("?") ? "&" : "?";
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      customer_email: request.contactEmail,
      line_items: [{
        price_data: {
          currency: "usd",
          product_data: {
            name: `Deposit — ${request.makeModel || request.lotNumber || "vehicle request"}`,
            description: `${Math.round(DEPOSIT_PERCENT * 100)}% deposit. Refund terms apply.`,
          },
          unit_amount: amount,
        },
        quantity: 1,
      }],
      metadata: { requestId: request.id, paymentId: payment.id },
      success_url: `${dashboardUrl}${separator}deposit=pending`,
      cancel_url: `${appUrl}/api/payments/cancel?paymentId=${encodeURIComponent(payment.id)}&token=${encodeURIComponent(token || "")}`,
    }, { idempotencyKey: payment.id });

    if (!session.url) throw new Error("Stripe returned no checkout URL.");
    await prisma.payment.update({ where: { id: payment.id }, data: { providerReference: session.id } });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    const limited = rateLimitResponse(error);
    if (limited) return limited;
    if (paymentId) await failPayment(paymentId, error instanceof Error ? error.message : "Checkout failed");
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof PaymentVerificationError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Stripe checkout failed:", error);
    return NextResponse.json({ error: "Card checkout is temporarily unavailable." }, { status: 503 });
  }
}
