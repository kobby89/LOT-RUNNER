/**
 * The one function that decides what a customer owes.
 * Keep every quote — on the landing page calculator, in the API, in emails,
 * on invoices — running through this so the number never drifts.
 */
export type QuoteInput = {
  hammer: number; // winning bid / Buy-It-Now price
  auctionFees: number; // auction house + doc fees, passed through at cost
  feePercent?: number; // Lotrunner's service fee, default 10%
};

export type Quote = {
  hammer: number;
  auctionFees: number;
  feePercent: number;
  fee: number;
  total: number;
};

export type QuoteCents = {
  hammerCents: number;
  auctionFeesCents: number;
  feeBps: number;
  feeCents: number;
  totalCents: number;
};

import { bpsToPercent, centsToDollars, dollarsToCents, formatUSDCents, percentToBps } from "@/lib/money";

export function calculateQuote({ hammer, auctionFees, feePercent = 0.1 }: QuoteInput): Quote {
  const quote = calculateQuoteCents({
    hammerCents: dollarsToCents(hammer || 0, "hammer"),
    auctionFeesCents: dollarsToCents(auctionFees || 0, "auction fees"),
    feeBps: percentToBps(feePercent),
  });

  return {
    hammer: centsToDollars(quote.hammerCents),
    auctionFees: centsToDollars(quote.auctionFeesCents),
    feePercent: bpsToPercent(quote.feeBps),
    fee: centsToDollars(quote.feeCents),
    total: centsToDollars(quote.totalCents),
  };
}

export function calculateQuoteCents({
  hammerCents,
  auctionFeesCents,
  feeBps = 1000,
}: {
  hammerCents: number;
  auctionFeesCents: number;
  feeBps?: number;
}): QuoteCents {
  if (!Number.isSafeInteger(hammerCents) || hammerCents < 0) throw new RangeError("Invalid hammer price.");
  if (!Number.isSafeInteger(auctionFeesCents) || auctionFeesCents < 0) throw new RangeError("Invalid auction fees.");
  bpsToPercent(feeBps);

  const feeCents = Math.round((hammerCents * feeBps) / 10_000);
  const totalCents = hammerCents + auctionFeesCents + feeCents;
  if (!Number.isSafeInteger(totalCents)) throw new RangeError("Quote total is too large.");

  return { hammerCents, auctionFeesCents, feeBps, feeCents, totalCents };
}

export function formatUSD(n: number) {
  return formatUSDCents(dollarsToCents(n));
}
