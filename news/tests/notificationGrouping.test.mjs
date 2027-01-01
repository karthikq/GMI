import test from "node:test";
import assert from "node:assert/strict";
import { groupSimilarNotifications } from "../src/lib/notifications/grouping.ts";

function item(overrides = {}) {
  return {
    id: "1",
    notificationId: "notification-1",
    type: "SYSTEM",
    priority: "HIGH",
    title: "News source repeatedly failing",
    body: "RBI — Press Releases: Feed responded 404.",
    url: "/admin/sources",
    createdAt: "2027-01-01T10:00:00.000Z",
    ...overrides,
  };
}

test("groups identical notifications and preserves their order", () => {
  const first = item();
  const second = item({ id: "2", createdAt: "2027-01-01T09:00:00.000Z" });

  assert.deepEqual(groupSimilarNotifications([first, second]), [[first, second]]);
});

test("keeps notifications separate when type, body, title, or destination differs", () => {
  const notifications = [
    item(),
    item({ id: "2", body: "Feed responded 500." }),
    item({ id: "3", type: "ANNOUNCEMENT" }),
    item({ id: "4", title: "Different alert" }),
    item({ id: "5", url: "/admin/discovery" }),
  ];

  assert.deepEqual(groupSimilarNotifications(notifications), notifications.map((n) => [n]));
});

test("does not regroup article-comment notifications", () => {
  const first = item({ type: "ARTICLE_COMMENT" });
  const second = item({ id: "2", type: "ARTICLE_COMMENT" });

  assert.deepEqual(groupSimilarNotifications([first, second]), [[first], [second]]);
});
