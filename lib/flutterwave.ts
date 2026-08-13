/**
 * Thin wrapper around Flutterwave's Standard (hosted) payment API.
 * Flutterwave shows Mobile Money (MTN, Vodafone Cash, AirtelTigo in
 * Ghana; bank transfer/USSD/card in Nigeria) automatically based on
 * the currency you pass, same as Paystack did — just a different
 * processor per your preference.
 *
 * Quotes are calculated in USD; the checkout route converts the exact
 * USD deposit to local minor units before creating a payment record.
 * The verification route requires that same reference, amount, and
 * currency before advancing the request.
 */

const FLW_BASE = "https://api.flutterwave.com/v3";

export type FlutterwaveCurrency = "GHS" | "NGN";

export async function initializeFlutterwavePayment(params: {
  tx_ref: string;
  amount: number; // in whole currency units (GHS/NGN), not smallest unit
  currency: FlutterwaveCurrency;
  redirect_url: string;
  customerEmail: string;
  customerName: string;
  meta?: Record<string, unknown>;
}) {
  if (!process.env.FLW_SECRET_KEY) throw new Error("Flutterwave is not configured.");
  const res = await fetch(`${FLW_BASE}/payments`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      tx_ref: params.tx_ref,
      amount: params.amount,
      currency: params.currency,
      redirect_url: params.redirect_url,
      customer: { email: params.customerEmail, name: params.customerName },
      meta: params.meta,
      // Nudges Flutterwave's hosted page toward Mobile Money as the
      // lead option for these markets; customers can still pick card.
      payment_options: params.currency === "GHS" ? "mobilemoneyghana,card" : "card,banktransfer,ussd",
    }),
  });

  const data = await res.json() as { status?: string; message?: string; data?: { link?: string } };

  if (!res.ok || data.status !== "success" || !data.data?.link) {
    throw new Error(data.message || "Flutterwave initialization failed");
  }

  return { link: data.data.link };
}

export type VerifiedFlutterwaveTransaction = {
  id: number;
  tx_ref: string;
  status: string;
  amount: number;
  currency: string;
  meta?: { requestId?: string; paymentId?: string };
};

export async function verifyFlutterwaveTransaction(transactionId: number) {
  if (!process.env.FLW_SECRET_KEY) throw new Error("Flutterwave is not configured.");
  const res = await fetch(`${FLW_BASE}/transactions/${encodeURIComponent(String(transactionId))}/verify`, {
    headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` },
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await res.json() as {
    status?: string;
    message?: string;
    data?: VerifiedFlutterwaveTransaction;
  };
  if (!res.ok || payload.status !== "success" || !payload.data) {
    throw new Error(payload.message || "Flutterwave verification failed");
  }
  return payload.data;
}
