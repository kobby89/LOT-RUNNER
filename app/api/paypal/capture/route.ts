import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { capturePaypalOrder } from "@/lib/paypal";
import { sendDepositReceivedEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/app-url";
import { decimalStringToMinor } from "@/lib/money";
import { completeVerifiedPayment, PaymentVerificationError } from "@/lib/payment-integrity";
import { decryptDashboardToken } from "@/lib/request-access";

export async function GET(req: NextRequest) {
  const orderId = req.nextUrl.searchParams.get("token");
  const paymentId = req.nextUrl.searchParams.get("paymentId");
  let appUrl: string;
  try {
    appUrl = getAppUrl(req);
  } catch {
    return NextResponse.json({ error: "Application URL is not configured." }, { status: 503 });
  }

  if (!orderId || !paymentId) return NextResponse.redirect(`${appUrl}/?payment=invalid`);

  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { request: true } });
  if (!payment || payment.provider !== "PAYPAL" || payment.providerReference !== orderId) {
    return NextResponse.redirect(`${appUrl}/?payment=invalid`);
  }
  const dashboardToken = decryptDashboardToken(payment.request.accessTokenCiphertext);
  const dashboardUrl = `${appUrl}/dashboard/${payment.requestId}${dashboardToken ? `?token=${encodeURIComponent(dashboardToken)}` : ""}`;
  if (payment.status === "COMPLETED") {
    return NextResponse.redirect(`${dashboardUrl}${dashboardUrl.includes("?") ? "&" : "?"}deposit=success`);
  }

  try {
    const capture = await capturePaypalOrder(orderId);
    const unit = capture.purchase_units?.find((item) => item.reference_id === payment.id);
    const captured = unit?.payments?.captures?.find((item) => item.status === "COMPLETED");
    if (capture.status !== "COMPLETED" || unit?.custom_id !== payment.requestId || !captured?.id || !captured.amount?.value) {
      throw new PaymentVerificationError("PayPal capture data did not match the payment record.");
    }

    const result = await completeVerifiedPayment({
      paymentId: payment.id,
      provider: "PAYPAL",
      providerReference: orderId,
      providerTransactionId: captured.id,
      amountMinor: decimalStringToMinor(captured.amount.value),
      currency: captured.amount.currency_code || "",
      note: "Deposit received via PayPal.",
      metadata: { orderId, captureId: captured.id },
    });

    if (!result.duplicate && result.advanced) {
      await sendDepositReceivedEmail(payment.request.contactEmail, payment.request.customerName, dashboardUrl);
    }
    return NextResponse.redirect(`${dashboardUrl}${dashboardUrl.includes("?") ? "&" : "?"}deposit=success`);
  } catch (error) {
    console.error("PayPal capture failed:", error);
    return NextResponse.redirect(`${dashboardUrl}${dashboardUrl.includes("?") ? "&" : "?"}deposit=failed`);
  }
}
