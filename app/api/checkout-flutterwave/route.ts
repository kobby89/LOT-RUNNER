import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { depositAmountCents } from "@/lib/stripe";
import { initializeFlutterwavePayment, FlutterwaveCurrency } from "@/lib/flutterwave";
import { convertUsdCentsToMinor } from "@/lib/fx";
import { getAppUrl } from "@/lib/app-url";
import { rateLimitResponse } from "@/lib/api-errors";
import { readJson, RequestBodyError } from "@/lib/http";
import { centsToDollars } from "@/lib/money";
import { createPendingPayment, failPayment, PaymentVerificationError, requireDepositReady } from "@/lib/payment-integrity";
import { enforceRateLimit } from "@/lib/rate-limit";
import { decryptDashboardToken, hasDashboardAccess } from "@/lib/request-access";

const CheckoutSchema = z.object({
  requestId: z.string().cuid(),
  currency: z.enum(["GHS", "NGN"]),
});

export async function POST(req: NextRequest) {
  let paymentId: string | null = null;
  try {
    await enforceRateLimit(req, "flutterwave-checkout", { limit: 10, windowMs: 15 * 60_000 });
    const parsed = CheckoutSchema.safeParse(await readJson(req, 2_000));
    if (!parsed.success) return NextResponse.json({ error: "Invalid request or currency." }, { status: 400 });

    const request = await prisma.request.findUnique({ where: { id: parsed.data.requestId } });
    if (!request || !hasDashboardAccess(request.accessTokenHash, req.headers.get("x-dashboard-token"))) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    requireDepositReady(request);

    const usdCents = depositAmountCents(request.quotedTotalCents!);
    const amountMinor = await convertUsdCentsToMinor(usdCents, parsed.data.currency);
    const payment = await createPendingPayment({
      requestId: request.id,
      provider: "FLUTTERWAVE",
      amountMinor,
      currency: parsed.data.currency,
      usdEquivalentCents: usdCents,
    });
    paymentId = payment.id;
    const txRef = `lotrunner-${payment.id}`;
    await prisma.payment.update({ where: { id: payment.id }, data: { providerReference: txRef } });

    const token = decryptDashboardToken(request.accessTokenCiphertext);
    const appUrl = getAppUrl(req);
    const query = token ? `token=${encodeURIComponent(token)}&deposit=pending` : "deposit=pending";
    const initialized = await initializeFlutterwavePayment({
      tx_ref: txRef,
      amount: centsToDollars(amountMinor),
      currency: parsed.data.currency as FlutterwaveCurrency,
      redirect_url: `${appUrl}/dashboard/${request.id}?${query}`,
      customerEmail: request.contactEmail,
      customerName: request.customerName,
      meta: { requestId: request.id, paymentId: payment.id },
    });

    return NextResponse.json({ url: initialized.link });
  } catch (error) {
    const limited = rateLimitResponse(error);
    if (limited) return limited;
    if (paymentId) await failPayment(paymentId, error instanceof Error ? error.message : "Checkout failed");
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof PaymentVerificationError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Flutterwave checkout failed:", error);
    return NextResponse.json({ error: "Mobile Money checkout is temporarily unavailable." }, { status: 503 });
  }
}
