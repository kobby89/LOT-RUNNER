import type { RequestStatus } from "@prisma/client";

const ALLOWED: Record<RequestStatus, RequestStatus[]> = {
  SUBMITTED: ["QUOTE_SENT", "CANCELLED"],
  QUOTE_SENT: ["QUOTE_APPROVED", "CANCELLED"],
  QUOTE_APPROVED: ["DEPOSIT_RECEIVED", "QUOTE_SENT", "CANCELLED"],
  DEPOSIT_RECEIVED: ["BIDDING_LIVE", "CANCELLED"],
  BIDDING_LIVE: ["WON", "LOST", "CANCELLED"],
  WON: ["INVOICED"],
  LOST: [],
  INVOICED: ["READY_FOR_PICKUP"],
  READY_FOR_PICKUP: [],
  CANCELLED: [],
};

export function canTransition(from: RequestStatus, to: RequestStatus): boolean {
  return from === to || ALLOWED[from].includes(to);
}

export function isStatusChange(from: RequestStatus, to?: RequestStatus): to is RequestStatus {
  return !!to && from !== to;
}
