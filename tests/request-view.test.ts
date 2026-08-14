import assert from "node:assert/strict";
import test from "node:test";
import type { Request } from "@prisma/client";
import { customerRequestView } from "../lib/request-view";

test("the customer API view omits PII and access credentials", () => {
  const request: Request = {
    id: "request_1",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    customerName: "Private Customer",
    contactEmail: "private@example.test",
    contactPhone: "+1 555 0100",
    accessTokenHash: "secret-hash",
    accessTokenCiphertext: "secret-ciphertext",
    lotNumber: "LOT-1",
    makeModel: "Test Vehicle",
    yearRangeMin: 2020,
    yearRangeMax: 2024,
    maxBudgetCents: 2_000_000,
    notes: "private notes",
    searchCriteria: { damage: "minor" },
    vehicleOptions: [],
    selectedOptionId: null,
    quotedHammerCents: 1_000_000,
    quotedAuctionFeesCents: 100_000,
    feeBps: 1_000,
    quotedTotalCents: 1_200_000,
    status: "QUOTE_SENT",
  };

  const view = customerRequestView(request);
  for (const sensitive of [
    "customerName",
    "contactEmail",
    "contactPhone",
    "accessTokenHash",
    "accessTokenCiphertext",
    "notes",
    "searchCriteria",
  ]) {
    assert.equal(Object.hasOwn(view, sensitive), false, `${sensitive} must not be exposed`);
  }
  assert.equal(view.quotedTotal, 12_000);
});
