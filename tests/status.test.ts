import assert from "node:assert/strict";
import test from "node:test";
import { canTransition } from "../lib/status";

test("normal request progression is allowed", () => {
  assert.equal(canTransition("SUBMITTED", "QUOTE_SENT"), true);
  assert.equal(canTransition("QUOTE_APPROVED", "DEPOSIT_RECEIVED"), true);
  assert.equal(canTransition("BIDDING_LIVE", "WON"), true);
  assert.equal(canTransition("INVOICED", "READY_FOR_PICKUP"), true);
});

test("skipping payment and reversing terminal states is rejected", () => {
  assert.equal(canTransition("SUBMITTED", "WON"), false);
  assert.equal(canTransition("QUOTE_SENT", "DEPOSIT_RECEIVED"), false);
  assert.equal(canTransition("READY_FOR_PICKUP", "SUBMITTED"), false);
});

test("saving the current status is idempotent", () => {
  assert.equal(canTransition("QUOTE_SENT", "QUOTE_SENT"), true);
});
