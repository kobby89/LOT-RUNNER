import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../../lib/prisma";
import {
  completeVerifiedPayment,
  createPendingPayment,
  PaymentVerificationError,
} from "../../lib/payment-integrity";

test("a verified deposit advances an approved request exactly once", async (t) => {
  const request = await prisma.request.create({
    data: {
      customerName: "CI payment test",
      contactEmail: `payment-${crypto.randomUUID()}@example.test`,
      makeModel: "Test Vehicle",
      maxBudgetCents: 2_000_000,
      quotedHammerCents: 1_500_000,
      quotedAuctionFeesCents: 100_000,
      quotedTotalCents: 1_760_000,
      status: "QUOTE_APPROVED",
    },
  });
  t.after(async () => {
    await prisma.request.delete({ where: { id: request.id } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  const payment = await createPendingPayment({
    requestId: request.id,
    provider: "STRIPE",
    amountMinor: 200_00,
    currency: "USD",
    usdEquivalentCents: 200_00,
    providerReference: `cs_test_${crypto.randomUUID()}`,
  });

  await assert.rejects(
    createPendingPayment({
      requestId: request.id,
      provider: "PAYPAL",
      amountMinor: 200_00,
      currency: "USD",
      usdEquivalentCents: 200_00,
    }),
    PaymentVerificationError,
  );

  const first = await completeVerifiedPayment({
    paymentId: payment.id,
    provider: "STRIPE",
    providerReference: payment.providerReference!,
    providerTransactionId: `pi_test_${crypto.randomUUID()}`,
    amountMinor: 200_00,
    currency: "USD",
    note: "Verified CI deposit.",
  });
  assert.deepEqual(first, { duplicate: false, advanced: true, requestId: request.id });

  const replay = await completeVerifiedPayment({
    paymentId: payment.id,
    provider: "STRIPE",
    providerReference: payment.providerReference!,
    providerTransactionId: `pi_replay_${crypto.randomUUID()}`,
    amountMinor: 200_00,
    currency: "USD",
    note: "Replayed CI webhook.",
  });
  assert.deepEqual(replay, { duplicate: true, advanced: false, requestId: request.id });

  const persisted = await prisma.request.findUniqueOrThrow({
    where: { id: request.id },
    include: { statusEvents: true, payments: true },
  });
  assert.equal(persisted.status, "DEPOSIT_RECEIVED");
  assert.equal(persisted.statusEvents.filter((event) => event.status === "DEPOSIT_RECEIVED").length, 1);
  assert.equal(persisted.payments[0]?.status, "COMPLETED");
});
