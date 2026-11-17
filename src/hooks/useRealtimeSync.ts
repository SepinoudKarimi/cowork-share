import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import type { Table } from "@/api/types";
import { qk, usePrefs, useSession } from "@/hooks/queries";
import i18n from "@/i18n";
import { notificationTarget } from "@/lib/notification-links";
import { renderNotification } from "@/lib/notifications";
import { browserChannel } from "@/lib/push";

/** Which cached queries a change to each table can affect. */
const TABLE_KEYS: Record<Table, readonly (readonly string[])[]> = {
  spaces: [qk.spaces, ["space"], qk.discover],
  memberships: [qk.spaces, ["space"], ["requests"], qk.discover],
  invites: [["space"]],
  requests: [["requests"], ["request"], qk.spaces, ["activity-feed"]],
  participants: [["requests"], ["request"], qk.spaces],
  purchases: [["requests"], ["request"], ["activity-feed"]],
  messages: [["messages"]],
  notifications: [qk.notifications],
  profiles: [["space"], ["requests"], ["request"]],
  prefs: [qk.prefs, qk.spaceLevels],
  favorites: [qk.favorites],
};

/**
 * Keeps every query fresh from realtime events, pops toasts for new notifications
 * (unless delivered silently during quiet hours), and runs the maintenance tick.
 */
export function useRealtimeSync() {
  const qc = useQueryClient();
  const { user } = useSession();
  const navigate = useNavigate();
  const { data: prefs } = usePrefs();
  const pushRef = useRef(false);
  pushRef.current = !!prefs?.browser_push;

  useEffect(() => {
    return api.subscribe((e) => {
      const keys = new Set<string>();
      for (const t of e.tables) for (const k of TABLE_KEYS[t]) keys.add(JSON.stringify(k));
      for (const k of keys) void qc.invalidateQueries({ queryKey: JSON.parse(k) as string[] });

      for (const n of e.notifications) {
        if (n.user_id !== user.id || n.silent) continue;
        const target = notificationTarget(n);
        const open = () => target && void navigate(target);
        const { title, body, space } = renderNotification(n, i18n.t);
        const heading = space ? `${space} · ${title}` : title;
        toast(heading, { description: body, action: target ? { label: i18n.t("notifications.view"), onClick: open } : undefined });
        if (pushRef.current && document.visibilityState === "hidden") browserChannel.deliver({ ...n, title: heading, body }, open);
      }
    });
  }, [qc, user.id, navigate]);

  useEffect(() => {
    const run = () => void api.runMaintenance().catch(() => {});
    run();
    const t = setInterval(run, 30_000);
    return () => clearInterval(t);
  }, []);
}
