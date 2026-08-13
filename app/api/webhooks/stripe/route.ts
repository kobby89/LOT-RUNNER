import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import { sendDepositReceivedEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/app-url";
import { completeVerifiedPayment, PaymentVerificationError } from "@/lib/payment-integrity";
import { decryptDashboardToken } from "@/lib/request-access";

export async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, secret);
  } catch (error) {
    console.error("Stripe webhook signature verification failed:", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type !== "checkout.session.completed") return NextResponse.json({ received: true });

  const session = event.data.object as Stripe.Checkout.Session;
  const paymentId = session.metadata?.paymentId;
  if (!paymentId) return NextResponse.json({ received: true });
  if (session.payment_status !== "paid" || session.amount_total == null || !session.currency) {
    return NextResponse.json({ error: "Payment is not settled." }, { status: 409 });
  }

  try {
    const result = await completeVerifiedPayment({
      paymentId,
      provider: "STRIPE",
      providerReference: session.id,
      providerTransactionId:
        typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id,
      amountMinor: session.amount_total,
      currency: session.currency.toUpperCase(),
      note: `Deposit of $${(session.amount_total / 100).toFixed(2)} received via Stripe.`,
      metadata: { eventId: event.id, sessionId: session.id },
    });

    if (!result.duplicate && result.advanced) {
      const request = await prisma.request.findUniqueOrThrow({ where: { id: result.requestId } });
      const token = decryptDashboardToken(request.accessTokenCiphertext);
      const dashboardUrl = `${getAppUrl(req)}/dashboard/${request.id}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
      await sendDepositReceivedEmail(request.contactEmail, request.customerName, dashboardUrl);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook verification failed:", error);
    return NextResponse.json(
      { error: error instanceof PaymentVerificationError ? error.message : "Webhook processing failed." },
      { status: error instanceof PaymentVerificationError ? 400 : 500 }
    );
  }
}
