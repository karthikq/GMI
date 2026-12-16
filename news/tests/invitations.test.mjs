import assert from "node:assert/strict";
import test from "node:test";
import {
  hashInvitationToken,
  isKnownRole,
  invitationDisplayState,
  roleAfterInvitation,
} from "../src/lib/invitationPolicy.ts";

test("invitation tokens are stored as deterministic SHA-256 hashes, never as the token", () => {
  const token = "a".repeat(64);
  const hash = hashInvitationToken(token);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.notEqual(hash, token);
  assert.equal(hashInvitationToken(token), hash);
  assert.notEqual(hashInvitationToken(token), hashInvitationToken("b".repeat(64)));
});

test("acceptance upgrades newsroom access without downgrading an existing higher role", () => {
  assert.deepEqual(roleAfterInvitation("reader", "journalist"), {
    role: "journalist",
    changed: true,
  });
  assert.deepEqual(roleAfterInvitation("journalist", "editor"), {
    role: "editor",
    changed: true,
  });
  assert.deepEqual(roleAfterInvitation("editor", "journalist"), {
    role: "editor",
    changed: false,
  });
  assert.deepEqual(roleAfterInvitation("admin", "editor"), {
    role: "admin",
    changed: false,
  });
});

test("unknown stored roles are not treated as ordinary readers", () => {
  assert.equal(isKnownRole("admin"), true);
  assert.equal(isKnownRole("editorial"), true);
  assert.equal(isKnownRole("root"), false);
});

test("expired pending invitations are displayed as expired without changing other states", () => {
  const now = new Date("2026-07-14T12:00:00.000Z");
  assert.equal(
    invitationDisplayState("pending", new Date("2026-07-14T11:59:59.999Z"), now),
    "expired",
  );
  assert.equal(
    invitationDisplayState("pending", new Date("2026-07-14T12:00:00.001Z"), now),
    "pending",
  );
  assert.equal(
    invitationDisplayState("revoked", new Date("2026-07-14T11:00:00.000Z"), now),
    "revoked",
  );
});
