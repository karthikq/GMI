import type { InboxItem } from "./queries";

export function groupSimilarNotifications(items: InboxItem[]): InboxItem[][] {
  const groups: InboxItem[][] = [];
  const groupByKey = new Map<string, InboxItem[]>();

  for (const item of items) {
    if (item.type === "ARTICLE_COMMENT") {
      groups.push([item]);
      continue;
    }

    const key = JSON.stringify([item.type, item.title, item.body, item.url]);
    const existing = groupByKey.get(key);
    if (existing) {
      existing.push(item);
    } else {
      const group = [item];
      groups.push(group);
      groupByKey.set(key, group);
    }
  }

  return groups;
}
