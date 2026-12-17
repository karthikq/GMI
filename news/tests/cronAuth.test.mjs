import test from "node:test";
import assert from "node:assert/strict";
import { cronAuthorizationError, isValidBearerToken } from "../src/lib/cronAuth.ts";

test("cron bearer authentication requires an exact configured token", () => {
  assert.equal(isValidBearerToken("top-secret", "Bearer top-secret"), true);
  assert.equal(isValidBearerToken("top-secret", "bearer top-secret"), true);
  assert.equal(isValidBearerToken("top-secret", null), false);
  assert.equal(isValidBearerToken("top-secret", "Bearer wrong"), false);
  assert.equal(isValidBearerToken("top-secret", "Bearer top-secret extra"), false);
  assert.equal(isValidBearerToken(undefined, "Bearer top-secret"), false);
});

test("cron endpoints fail closed when the server secret is missing or invalid", () => {
  const previous = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  assert.equal(cronAuthorizationError(new Request("https://example.test/cron")).status, 503);

  process.env.CRON_SECRET = "top-secret";
  assert.equal(
    cronAuthorizationError(new Request("https://example.test/cron", { headers: { authorization: "Bearer wrong" } })).status,
    401,
  );
  assert.equal(
    cronAuthorizationError(new Request("https://example.test/cron", { headers: { authorization: "Bearer top-secret" } })),
    null,
  );

  if (previous === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = previous;
});
