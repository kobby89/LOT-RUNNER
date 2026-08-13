import type { Payment, Request, StatusEvent } from "@prisma/client";
import { bpsToPercent, centsToDollars } from "@/lib/money";

type RequestWithRelations = Request & { statusEvents?: StatusEvent[]; payments?: Payment[] };

function moneyFields(request: Request) {
  return {
    maxBudget: request.maxBudgetCents == null ? null : centsToDollars(request.maxBudgetCents),
    quotedHammer: request.quotedHammerCents == null ? null : centsToDollars(request.quotedHammerCents),
    quotedAuctionFees:
      request.quotedAuctionFeesCents == null ? null : centsToDollars(request.quotedAuctionFeesCents),
    feePercent: bpsToPercent(request.feeBps),
    quotedTotal: request.quotedTotalCents == null ? null : centsToDollars(request.quotedTotalCents),
  };
}

export function adminRequestView(request: RequestWithRelations) {
  const { accessTokenHash: _accessTokenHash, accessTokenCiphertext: _accessTokenCiphertext,
    maxBudgetCents: _max, quotedHammerCents: _hammer,
    quotedAuctionFeesCents: _fees, feeBps: _bps, quotedTotalCents: _total, ...safe } = request;
  return { ...safe, ...moneyFields(request) };
}

export function customerRequestView(request: RequestWithRelations) {
  return {
    id: request.id,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    lotNumber: request.lotNumber,
    makeModel: request.makeModel,
    vehicleOptions: request.vehicleOptions,
    selectedOptionId: request.selectedOptionId,
    status: request.status,
    statusEvents: request.statusEvents,
    ...moneyFields(request),
  };
}
