import { Prisma, type PaymentProvider } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export class PaymentVerificationError extends Error {}

export async function createPendingPayment({
  requestId,
  provider,
  amountMinor,
  currency,
  usdEquivalentCents,
  providerReference,
}: {
  requestId: string;
  provider: PaymentProvider;
  amountMinor: number;
  currency: string;
  usdEquivalentCents: number;
  providerReference?: string;
}) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new PaymentVerificationError("Invalid deposit amount.");
  try {
    return await prisma.$transaction(async (tx) => {
      const active = await tx.payment.findFirst({
        where: { requestId, purpose: "DEPOSIT", status: { in: ["PENDING", "COMPLETED"] } },
      });
      if (active?.status === "COMPLETED") throw new PaymentVerificationError("A deposit has already been paid.");
      if (active) throw new PaymentVerificationError("A deposit checkout is already in progress. Cancel it before choosing another method.");
      return tx.payment.create({
        data: { requestId, provider, amountMinor, currency, usdEquivalentCents, providerReference },
      });
    });
  } catch (error) {
    if (error instanceof PaymentVerificationError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new PaymentVerificationError("A deposit checkout is already in progress.");
    }
    throw error;
  }
}

export async function failPayment(paymentId: string, reason: string) {
  await prisma.payment.updateMany({
    where: { id: paymentId, status: "PENDING" },
    data: { status: "FAILED", metadata: { reason: reason.slice(0, 500) } },
  });
}

export async function completeVerifiedPayment({
  paymentId,
  provider,
  providerReference,
  providerTransactionId,
  amountMinor,
  currency,
  note,
  metadata,
}: {
  paymentId: string;
  provider: PaymentProvider;
  providerReference: string;
  providerTransactionId?: string;
  amountMinor: number;
  currency: string;
  note: string;
  metadata?: Record<string, unknown>;
}) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.provider !== provider) throw new PaymentVerificationError("Payment record not found.");
    if (payment.status === "COMPLETED") return { duplicate: true, advanced: false, requestId: payment.requestId };
    if (payment.status !== "PENDING") throw new PaymentVerificationError("Payment is not pending.");
    if (payment.providerReference !== providerReference) throw new PaymentVerificationError("Payment reference mismatch.");
    if (payment.amountMinor !== amountMinor || payment.currency !== currency.toUpperCase()) {
      throw new PaymentVerificationError("Payment amount or currency mismatch.");
    }

    const claimed = await tx.payment.updateMany({
      where: { id: payment.id, status: "PENDING" },
      data: {
        status: "COMPLETED",
        providerTransactionId,
        completedAt: new Date(),
        metadata: metadata as Prisma.InputJsonValue | undefined,
      },
    });
    if (claimed.count === 0) return { duplicate: true, advanced: false, requestId: payment.requestId };

    const advanced = await tx.request.updateMany({
      where: { id: payment.requestId, status: "QUOTE_APPROVED" },
      data: { status: "DEPOSIT_RECEIVED" },
    });

    if (advanced.count === 1) {
      await tx.statusEvent.create({
        data: { requestId: payment.requestId, status: "DEPOSIT_RECEIVED", note },
      });
    } else {
      const request = await tx.request.findUniqueOrThrow({ where: { id: payment.requestId } });
      await tx.statusEvent.create({
        data: {
          requestId: payment.requestId,
          status: request.status,
          note: `${note} Payment requires manual review because the request was ${request.status}.`,
        },
      });
    }

    return { duplicate: false, advanced: advanced.count === 1, requestId: payment.requestId };
  });
}

export function requireDepositReady(request: { status: string; quotedTotalCents: number | null }) {
  if (request.status !== "QUOTE_APPROVED") {
    throw new PaymentVerificationError("The quote must be approved before a deposit can be paid.");
  }
  if (!request.quotedTotalCents || request.quotedTotalCents <= 0) {
    throw new PaymentVerificationError("This request does not have a valid quote.");
  }
}
