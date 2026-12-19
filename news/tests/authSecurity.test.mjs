import test from "node:test";
import assert from "node:assert/strict";
import { createAuthToken, hashAuthToken } from "../src/lib/authTokenCrypto.ts";
import { passwordProblem } from "../src/lib/passwordRules.ts";

test("auth tokens are random and stored only as SHA-256 hashes", () => {
  const first = createAuthToken();
  const second = createAuthToken();
  assert.notEqual(first, second);
  assert.equal(first.length >= 43, true);
  assert.equal(hashAuthToken(first).length, 64);
  assert.equal(hashAuthToken(first), hashAuthToken(first));
  assert.notEqual(hashAuthToken(first), first);
});

test("password validation requires 8 characters, uppercase, and a special character", () => {
  assert.equal(passwordProblem("Abcdefg!"), null);
  assert.equal(passwordProblem("Abcdef!"), "Password needs: at least 8 characters.");
  assert.equal(passwordProblem("abcdefg!"), "Password needs: at least one uppercase letter.");
  assert.equal(passwordProblem("A".repeat(8)), "Password needs: at least one special character.");
});
