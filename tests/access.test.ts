import assert from "node:assert/strict";
import test from "node:test";

process.env.DASHBOARD_TOKEN_SECRET = "test-dashboard-secret-that-is-at-least-thirty-two-chars";
process.env.ADMIN_SESSION_SECRET = "test-session-secret-that-is-at-least-thirty-two-chars";
process.env.ADMIN_TOKEN = "test-admin-password-long-enough";

test("dashboard tokens are hashed, encrypted, and verifiable", async () => {
  const { createDashboardAccess, decryptDashboardToken, hasDashboardAccess } = await import("../lib/request-access");
  const access = createDashboardAccess();
  assert.notEqual(access.token, access.hash);
  assert.notEqual(access.token, access.ciphertext);
  assert.equal(decryptDashboardToken(access.ciphertext), access.token);
  assert.equal(hasDashboardAccess(access.hash, access.token), true);
  assert.equal(hasDashboardAccess(access.hash, "wrong-token"), false);
  assert.equal(hasDashboardAccess(null, access.token), false);
});

test("admin sessions are signed and expire", async () => {
  const { createAdminSession, verifyAdminPassword, verifyAdminSession } = await import("../lib/admin-auth");
  const now = 1_800_000_000_000;
  const session = createAdminSession(now);
  assert.equal(verifyAdminPassword(process.env.ADMIN_TOKEN!), true);
  assert.equal(verifyAdminPassword("wrong"), false);
  assert.equal(verifyAdminSession(session, now + 1_000), true);
  assert.equal(verifyAdminSession(`${session}x`, now + 1_000), false);
  assert.equal(verifyAdminSession(session, now + 9 * 60 * 60 * 1_000), false);
});
