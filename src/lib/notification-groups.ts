import type { AppNotification } from "@/types";

export type DayGroup = "today" | "yesterday" | "earlier";

/** Group notifications (already sorted newest-first) into Today / Yesterday / Earlier buckets. */
export function groupByDay<T extends Pick<AppNotification, "created_at">>(list: T[], now = new Date()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const yesterday = today.getTime() - 864e5;
  const groups: { group: DayGroup; items: T[] }[] = [
    { group: "today", items: [] },
    { group: "yesterday", items: [] },
    { group: "earlier", items: [] },
  ];
  for (const n of list) {
    const time = new Date(n.created_at).getTime();
    groups[time >= today.getTime() ? 0 : time >= yesterday ? 1 : 2]!.items.push(n);
  }
  return groups.filter((g) => g.items.length);
}

export function unreadCount(list: Pick<AppNotification, "read">[]) {
  return list.filter((n) => !n.read).length;
}
