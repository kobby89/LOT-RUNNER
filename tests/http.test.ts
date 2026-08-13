import assert from "node:assert/strict";
import test from "node:test";
import { readJson, RequestBodyError } from "../lib/http";

test("JSON bodies are parsed within the byte limit", async () => {
  const request = new Request("https://lotrunner.example/api/test", {
    method: "POST",
    body: JSON.stringify({ ok: true }),
  });
  assert.deepEqual(await readJson(request, 100), { ok: true });
});

test("oversized and malformed JSON bodies are rejected", async () => {
  const oversized = new Request("https://lotrunner.example/api/test", {
    method: "POST",
    body: JSON.stringify({ value: "too long" }),
  });
  await assert.rejects(readJson(oversized, 5), (error: unknown) => {
    return error instanceof RequestBodyError && error.status === 413;
  });

  const malformed = new Request("https://lotrunner.example/api/test", {
    method: "POST",
    body: "{not-json}",
  });
  await assert.rejects(readJson(malformed), (error: unknown) => {
    return error instanceof RequestBodyError && error.status === 400;
  });
});
