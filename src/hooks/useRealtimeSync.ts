import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "@/api";
import type { Table } from "@/api/types";
import { useSession } from "@/context/session";
import { qk, usePrefs } from "@/hooks/queries";
import { browserChannel } from "@/lib/push";
import i18n from "@/i18n";
import { renderNotification } from "@/lib/notifications";

const TABLE_KEYS: Record<Table, readonly (readonly string[])[]> = {
  requests: [["requests"], ["request"]],
  participants: [["requests"], ["request"]],
  purchases: [["requests"], ["request"]],
  messages: [["messages"]],
  notifications: [qk.notifications],
  profiles: [["members"], ["requests"], ["request"]],
  prefs: [qk.prefs],
};

/** Keeps every query fresh from realtime events, pops toasts for new notifications, runs maintenance. */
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
      keys.forEach((k) => void qc.invalidateQueries({ queryKey: JSON.parse(k) as string[] }));

      for (const n of e.notifications) {
        if (n.user_id !== user.id) continue;
        const open = () => n.request_id && navigate(`/requests/${n.request_id}`);
        const { title, body } = renderNotification(n, i18n.t);
        toast(title, { description: body, action: n.request_id ? { label: i18n.t("notifications.view"), onClick: open } : undefined });
        if (pushRef.current && document.visibilityState === "hidden") browserChannel.deliver({ ...n, title, body }, open);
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
