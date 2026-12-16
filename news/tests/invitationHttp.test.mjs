import assert from "node:assert/strict";
import test from "node:test";
import { isSameOriginJsonPost } from "../src/lib/invitationHttp.ts";

const request = (headers = {}) =>
  new Request("https://news.example/api/newsroom/invitations/accept", {
    method: "POST",
    headers: new Headers(headers),
  });

test("invitation mutations require same-origin JSON POST requests", () => {
  assert.equal(
    isSameOriginJsonPost(
      request({
        Origin: "https://news.example",
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
      }),
    ),
    true,
  );
  assert.equal(
    isSameOriginJsonPost(
      request({
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      }),
    ),
    false,
  );
  assert.equal(
    isSameOriginJsonPost(
      request({
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
      }),
    ),
    false,
  );
  assert.equal(
    isSameOriginJsonPost(
      request({
        Origin: "https://news.example",
        "Content-Type": "text/plain",
      }),
    ),
    false,
  );
  assert.equal(
    isSameOriginJsonPost(
      request({
        Origin: "https://news.example",
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "cross-site",
      }),
    ),
    false,
  );
});

test("invitation mutations accept the public origin when served behind a reverse proxy", () => {
  const proxiedRequest = new Request("http://127.0.0.1:3000/api/admin/invitations", {
    method: "POST",
    headers: {
      Origin: "https://news.example",
      "Content-Type": "application/json",
      Host: "127.0.0.1:3000",
      "X-Forwarded-Host": "news.example",
      "X-Forwarded-Proto": "https",
    },
  });

  assert.equal(isSameOriginJsonPost(proxiedRequest), true);
});

test("invitation mutations still reject an unrelated origin behind a reverse proxy", () => {
  const proxiedRequest = new Request("http://127.0.0.1:3000/api/admin/invitations", {
    method: "POST",
    headers: {
      Origin: "https://evil.example",
      "Content-Type": "application/json",
      Host: "127.0.0.1:3000",
      "X-Forwarded-Host": "news.example",
      "X-Forwarded-Proto": "https",
    },
  });

  assert.equal(isSameOriginJsonPost(proxiedRequest), false);
});
