import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendDepositReceivedEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/app-url";
import { readJson, RequestBodyError } from "@/lib/http";
import { dollarsToCents } from "@/lib/money";
import { completeVerifiedPayment, PaymentVerificationError } from "@/lib/payment-integrity";
import { decryptDashboardToken } from "@/lib/request-access";
import { verifyFlutterwaveTransaction } from "@/lib/flutterwave";

function validWebhookHash(received: string | null) {
  const expected = process.env.FLW_WEBHOOK_SECRET_HASH;
  if (!received || !expected) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!validWebhookHash(req.headers.get("verif-hash"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  try {
    const event = await readJson<{ event?: string; data?: { id?: number } }>(req, 100_000);
    if (event.event !== "charge.completed" || !event.data?.id) return NextResponse.json({ received: true });

    const verified = await verifyFlutterwaveTransaction(event.data.id);
    const paymentId = verified.meta?.paymentId;
    if (verified.status !== "successful" || !paymentId) {
      throw new PaymentVerificationError("Flutterwave did not verify a successful payment.");
    }

    const result = await completeVerifiedPayment({
      paymentId,
      provider: "FLUTTERWAVE",
      providerReference: verified.tx_ref,
      providerTransactionId: String(verified.id),
      amountMinor: dollarsToCents(verified.amount, "Flutterwave amount"),
      currency: verified.currency,
      note: `Deposit of ${verified.amount.toFixed(2)} ${verified.currency} received via Flutterwave.`,
      metadata: { transactionId: verified.id, txRef: verified.tx_ref },
    });

    if (!result.duplicate && result.advanced) {
      const request = await prisma.request.findUniqueOrThrow({ where: { id: result.requestId } });
      const token = decryptDashboardToken(request.accessTokenCiphertext);
      const dashboardUrl = `${getAppUrl(req)}/dashboard/${request.id}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
      await sendDepositReceivedEmail(request.contactEmail, request.customerName, dashboardUrl);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Flutterwave webhook verification failed:", error);
    const status = error instanceof RequestBodyError ? error.status : error instanceof PaymentVerificationError ? 400 : 500;
    return NextResponse.json({ error: "Webhook processing failed." }, { status });
  }
}
