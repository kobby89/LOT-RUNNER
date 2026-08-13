const MAX_DOLLARS = 100_000_000;

export function dollarsToCents(value: number, field = "amount"): number {
  if (!Number.isFinite(value) || value < 0 || value > MAX_DOLLARS) {
    throw new RangeError(`${field} must be between $0 and $${MAX_DOLLARS.toLocaleString()}.`);
  }
  return Math.round(value * 100);
}

export function centsToDollars(cents: number): number {
  if (!Number.isSafeInteger(cents)) throw new RangeError("Money must be stored as integer cents.");
  return cents / 100;
}

export function percentToBps(percent: number): number {
  if (!Number.isFinite(percent) || percent < 0 || percent > 1) {
    throw new RangeError("Fee percentage must be between 0 and 1.");
  }
  return Math.round(percent * 10_000);
}

export function bpsToPercent(bps: number): number {
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) {
    throw new RangeError("Fee basis points must be between 0 and 10,000.");
  }
  return bps / 10_000;
}

export function decimalStringToMinor(value: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new RangeError("Invalid payment amount.");
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) throw new RangeError("Payment amount is too large.");
  return minor;
}

export function formatUSDCents(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(centsToDollars(cents));
}
