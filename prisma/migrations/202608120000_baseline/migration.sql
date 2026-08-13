CREATE TYPE "RequestStatus" AS ENUM (
  'SUBMITTED', 'QUOTE_SENT', 'QUOTE_APPROVED', 'DEPOSIT_RECEIVED',
  'BIDDING_LIVE', 'WON', 'LOST', 'INVOICED', 'READY_FOR_PICKUP', 'CANCELLED'
);

CREATE TABLE "Request" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "customerName" TEXT NOT NULL,
  "contactEmail" TEXT NOT NULL,
  "contactPhone" TEXT,
  "lotNumber" TEXT,
  "makeModel" TEXT,
  "yearRangeMin" INTEGER,
  "yearRangeMax" INTEGER,
  "maxBudget" DOUBLE PRECISION,
  "notes" TEXT,
  "searchCriteria" JSONB,
  "vehicleOptions" JSONB,
  "selectedOptionId" TEXT,
  "quotedHammer" DOUBLE PRECISION,
  "quotedAuctionFees" DOUBLE PRECISION,
  "feePercent" DOUBLE PRECISION NOT NULL DEFAULT 0.10,
  "quotedTotal" DOUBLE PRECISION,
  "status" "RequestStatus" NOT NULL DEFAULT 'SUBMITTED',
  CONSTRAINT "Request_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StatusEvent" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "status" "RequestStatus" NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StatusEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Request_status_idx" ON "Request"("status");
CREATE INDEX "Request_contactEmail_idx" ON "Request"("contactEmail");
CREATE INDEX "StatusEvent_requestId_idx" ON "StatusEvent"("requestId");

ALTER TABLE "StatusEvent" ADD CONSTRAINT "StatusEvent_requestId_fkey"
  FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;
