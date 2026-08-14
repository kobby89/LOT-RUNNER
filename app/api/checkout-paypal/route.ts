import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createPaypalOrder } from "@/lib/paypal";
import { depositAmountCents } from "@/lib/stripe";
import { getAppUrl } from "@/lib/app-url";
import { rateLimitResponse } from "@/lib/api-errors";
import { readJson, RequestBodyError } from "@/lib/http";
import { centsToDollars } from "@/lib/money";
import { createPendingPayment, failPayment, PaymentVerificationError, requireDepositReady } from "@/lib/payment-integrity";
import { enforceRateLimit } from "@/lib/rate-limit";
import { decryptDashboardToken, hasDashboardAccess } from "@/lib/request-access";

const CheckoutSchema = z.object({ requestId: z.string().cuid() });

export async function POST(req: NextRequest) {
  let paymentId: string | null = null;
  try {
    await enforceRateLimit(req, "paypal-checkout", { limit: 10, windowMs: 15 * 60_000 });
    const parsed = CheckoutSchema.safeParse(await readJson(req, 2_000));
    if (!parsed.success) return NextResponse.json({ error: "Invalid requestId" }, { status: 400 });

    const request = await prisma.request.findUnique({ where: { id: parsed.data.requestId } });
    if (!request || !hasDashboardAccess(request.accessTokenHash, req.headers.get("x-dashboard-token"))) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    requireDepositReady(request);

    const amountCents = depositAmountCents(request.quotedTotalCents!);
    const payment = await createPendingPayment({
      requestId: request.id,
      provider: "PAYPAL",
      amountMinor: amountCents,
      currency: "USD",
      usdEquivalentCents: amountCents,
    });
    paymentId = payment.id;
    const appUrl = getAppUrl(req);
    const token = decryptDashboardToken(request.accessTokenCiphertext);
    const { orderId, approveLink } = await createPaypalOrder({
      amountUSD: centsToDollars(amountCents),
      paymentId: payment.id,
      requestId: request.id,
      return_url: `${appUrl}/api/paypal/capture?paymentId=${encodeURIComponent(payment.id)}`,
      cancel_url: `${appUrl}/api/payments/cancel?paymentId=${encodeURIComponent(payment.id)}&token=${encodeURIComponent(token || "")}`,
    });
    await prisma.payment.update({ where: { id: payment.id }, data: { providerReference: orderId } });
    return NextResponse.json({ url: approveLink });
  } catch (error) {
    const limited = rateLimitResponse(error);
    if (limited) return limited;
    if (paymentId) await failPayment(paymentId, error instanceof Error ? error.message : "Checkout failed");
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof PaymentVerificationError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("PayPal checkout failed:", error);
    return NextResponse.json({ error: "PayPal checkout is temporarily unavailable." }, { status: 503 });
  }
}
