import test from "node:test";
import assert from "node:assert/strict";
import { canManageSources } from "../src/lib/roles.ts";

test("source management is available to admins and editors only", () => {
  assert.equal(canManageSources("admin"), true);
  assert.equal(canManageSources("editor"), true);
  assert.equal(canManageSources("journalist"), false);
  assert.equal(canManageSources("reader"), false);
  assert.equal(canManageSources(undefined), false);
});
