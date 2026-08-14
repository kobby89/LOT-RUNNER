import Stripe from "stripe";

let client: Stripe | null = null;

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured.");
  client ??= new Stripe(key, { apiVersion: "2024-06-20" });
  return client;
}

/**
 * How much of the quoted total we ask as a deposit before we place any
 * real bid on the customer's behalf. Flat percentage kept in one place
 * so it's easy to tune later (e.g. higher % for first-time customers).
 */
export const DEPOSIT_PERCENT = 0.2; // 20%

export function depositAmountCents(quotedTotal: number) {
  if (!Number.isSafeInteger(quotedTotal) || quotedTotal <= 0) throw new RangeError("Invalid quote total.");
  return Math.round(quotedTotal * DEPOSIT_PERCENT);
}
