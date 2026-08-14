import assert from "node:assert/strict";
import test from "node:test";
import { calculateQuote, calculateQuoteCents } from "../lib/fee";
import { decimalStringToMinor, dollarsToCents, percentToBps } from "../lib/money";

test("quote math is exact in cents", () => {
  assert.deepEqual(calculateQuoteCents({ hammerCents: 985_000, auctionFeesCents: 68_000, feeBps: 1_000 }), {
    hammerCents: 985_000,
    auctionFeesCents: 68_000,
    feeBps: 1_000,
    feeCents: 98_500,
    totalCents: 1_151_500,
  });
});

test("legacy calculator delegates to cent math", () => {
  assert.deepEqual(calculateQuote({ hammer: 0.1, auctionFees: 0.2, feePercent: 0.1 }), {
    hammer: 0.1,
    auctionFees: 0.2,
    feePercent: 0.1,
    fee: 0.01,
    total: 0.31,
  });
});

test("currency conversions validate malformed values", () => {
  assert.equal(dollarsToCents(12.345), 1235);
  assert.equal(percentToBps(0.1), 1000);
  assert.equal(decimalStringToMinor("12.30"), 1230);
  assert.throws(() => decimalStringToMinor("12.345"));
  assert.throws(() => dollarsToCents(Number.NaN));
});
