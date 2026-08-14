import assert from "node:assert/strict";
import test from "node:test";
import { normalizeDatabaseUrl } from "../lib/database-url";

const host = "aws-0-ca-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true";

test("repairs a missing pooler separator and URL-encodes the password", () => {
  const malformed = `postgresql://postgres.project-ref:"p@ss:word"${host}`;
  assert.equal(
    normalizeDatabaseUrl(malformed),
    `postgresql://postgres.project-ref:p%40ss%3Aword@${host}`,
  );
});

test("normalization is idempotent for an encoded Supabase pooler URL", () => {
  const valid = `postgresql://postgres.project-ref:p%40ss%3Aword@${host}`;
  assert.equal(normalizeDatabaseUrl(valid), valid);
});

test("strips an accidental assignment and outer quotes", () => {
  const copied = `DATABASE_URL="postgresql://postgres.project-ref:password@${host}"`;
  assert.equal(normalizeDatabaseUrl(copied), `postgresql://postgres.project-ref:password@${host}`);
});

test("leaves non-Supabase URLs unchanged", () => {
  const url = "postgresql://user:password@database.example.com:5432/app";
  assert.equal(normalizeDatabaseUrl(url), url);
});
