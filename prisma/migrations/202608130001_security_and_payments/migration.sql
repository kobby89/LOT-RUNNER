CREATE TYPE "PaymentProvider" AS ENUM ('STRIPE', 'PAYPAL', 'FLUTTERWAVE', 'WIRE');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED', 'REFUNDED');
CREATE TYPE "PaymentPurpose" AS ENUM ('DEPOSIT');

ALTER TABLE "Request"
  ADD COLUMN IF NOT EXISTS "vehicleOptions" JSONB,
  ADD COLUMN IF NOT EXISTS "selectedOptionId" TEXT,
  ADD COLUMN "accessTokenHash" TEXT,
  ADD COLUMN "accessTokenCiphertext" TEXT,
  ADD COLUMN "maxBudgetCents" INTEGER,
  ADD COLUMN "quotedHammerCents" INTEGER,
  ADD COLUMN "quotedAuctionFeesCents" INTEGER,
  ADD COLUMN "feeBps" INTEGER NOT NULL DEFAULT 1000,
  ADD COLUMN "quotedTotalCents" INTEGER;

UPDATE "Request"
SET
  "maxBudgetCents" = CASE WHEN "maxBudget" IS NULL THEN NULL ELSE ROUND("maxBudget" * 100)::INTEGER END,
  "quotedHammerCents" = CASE WHEN "quotedHammer" IS NULL THEN NULL ELSE ROUND("quotedHammer" * 100)::INTEGER END,
  "quotedAuctionFeesCents" = CASE WHEN "quotedAuctionFees" IS NULL THEN NULL ELSE ROUND("quotedAuctionFees" * 100)::INTEGER END,
  "feeBps" = ROUND("feePercent" * 10000)::INTEGER,
  "quotedTotalCents" = CASE WHEN "quotedTotal" IS NULL THEN NULL ELSE ROUND("quotedTotal" * 100)::INTEGER END;

-- Keep the legacy floating-point columns during the rollout. The currently
-- deployed application still reads them while this migration runs, whereas
-- the new application reads the exact integer-cent columns above. Remove the
-- legacy columns in a later cleanup migration after the new version has been
-- stable in production.

ALTER TABLE "Request"
  ADD CONSTRAINT "Request_money_nonnegative" CHECK (
    ("maxBudgetCents" IS NULL OR "maxBudgetCents" >= 0) AND
    ("quotedHammerCents" IS NULL OR "quotedHammerCents" >= 0) AND
    ("quotedAuctionFeesCents" IS NULL OR "quotedAuctionFeesCents" >= 0) AND
    ("quotedTotalCents" IS NULL OR "quotedTotalCents" >= 0) AND
    "feeBps" BETWEEN 0 AND 10000
  );

CREATE TABLE "Payment" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "provider" "PaymentProvider" NOT NULL,
  "purpose" "PaymentPurpose" NOT NULL DEFAULT 'DEPOSIT',
  "providerReference" TEXT,
  "providerTransactionId" TEXT,
  "amountMinor" INTEGER NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "usdEquivalentCents" INTEGER NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "metadata" JSONB,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RateLimitBucket" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 1,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_amount_currency_valid" CHECK (
    "amountMinor" > 0 AND
    "usdEquivalentCents" > 0 AND
    "currency" ~ '^[A-Z]{3}$'
  );

CREATE UNIQUE INDEX "Request_accessTokenHash_key" ON "Request"("accessTokenHash");
CREATE UNIQUE INDEX "Payment_providerReference_key" ON "Payment"("providerReference");
CREATE UNIQUE INDEX "Payment_providerTransactionId_key" ON "Payment"("providerTransactionId");
CREATE INDEX "Payment_requestId_status_idx" ON "Payment"("requestId", "status");
CREATE UNIQUE INDEX "Payment_one_active_purpose_per_request"
  ON "Payment"("requestId", "purpose") WHERE "status" IN ('PENDING', 'COMPLETED');
CREATE INDEX "RateLimitBucket_expiresAt_idx" ON "RateLimitBucket"("expiresAt");

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_requestId_fkey"
  FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- These tables live in Supabase's exposed public schema, but the application
-- reaches them only through Prisma's server-side database connection. With no
-- public policies, RLS blocks anon/authenticated Data API access while the
-- table owner used by Prisma continues to operate normally.
ALTER TABLE "Request" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StatusEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RateLimitBucket" ENABLE ROW LEVEL SECURITY;
