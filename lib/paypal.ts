/**
 * PayPal Orders v2 API — no SDK needed, just a couple of REST calls.
 * PAYPAL_MODE env var switches between sandbox (testing) and live.
 */

const PAYPAL_BASE =
  process.env.PAYPAL_MODE === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";

async function getAccessToken() {
  if (!process.env.PAYPAL_CLIENT_ID || !process.env.PAYPAL_CLIENT_SECRET) {
    throw new Error("PayPal is not configured.");
  }
  const auth = Buffer.from(
    `${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`
  ).toString("base64");

  const res = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  const data = await res.json() as { access_token?: string; error_description?: string };
  if (!res.ok) throw new Error(data.error_description || "PayPal auth failed");
  if (!data.access_token) throw new Error("PayPal auth returned no access token");
  return data.access_token;
}

export async function createPaypalOrder(params: {
  amountUSD: number;
  paymentId: string;
  requestId: string;
  return_url: string;
  cancel_url: string;
}) {
  const token = await getAccessToken();

  const res = await fetch(`${PAYPAL_BASE}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "PayPal-Request-Id": params.paymentId,
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: params.paymentId,
          custom_id: params.requestId,
          amount: { currency_code: "USD", value: params.amountUSD.toFixed(2) },
        },
      ],
      application_context: {
        return_url: params.return_url,
        cancel_url: params.cancel_url,
        user_action: "PAY_NOW",
      },
    }),
  });

  const data = await res.json() as { id?: string; message?: string; links?: Array<{ rel: string; href: string }> };
  if (!res.ok) throw new Error(data.message || "PayPal order creation failed");

  const approveLink = data.links?.find((link) => link.rel === "approve")?.href;
  if (!data.id || !approveLink) throw new Error("PayPal returned an incomplete order.");
  return { orderId: data.id, approveLink };
}

export async function capturePaypalOrder(orderId: string) {
  const token = await getAccessToken();

  const res = await fetch(`${PAYPAL_BASE}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  const data = await res.json() as PaypalCapture;
  if (!res.ok) throw new Error(data.message || "PayPal capture failed");
  return data;
}

export type PaypalCapture = {
  id?: string;
  status?: string;
  message?: string;
  purchase_units?: Array<{
    reference_id?: string;
    custom_id?: string;
    payments?: { captures?: Array<{ id?: string; status?: string; amount?: { currency_code?: string; value?: string } }> };
  }>;
};
