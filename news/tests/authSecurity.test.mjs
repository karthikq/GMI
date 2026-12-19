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

test("password validation requires 12 characters, uppercase, and a special character", () => {
  const uppercase = String.fromCharCode(65);
  const lowercase = String.fromCharCode(97);
  const special = String.fromCharCode(33);
  assert.equal(passwordProblem(uppercase.repeat(11) + special), null);
  assert.equal(passwordProblem(uppercase.repeat(10) + special), "Password needs: at least 12 characters.");
  assert.equal(passwordProblem(lowercase.repeat(11) + special), "Password needs: at least one uppercase letter.");
  assert.equal(passwordProblem(uppercase.repeat(12)), "Password needs: at least one special character.");
});
