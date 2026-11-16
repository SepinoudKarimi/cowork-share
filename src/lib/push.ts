import type { AppNotification } from "@/types";

/**
 * Delivery channels for notifications beyond the in-app center.
 * Today: the browser Notification API while the app is open.
 * Later: a `WebPushChannel` that registers a service worker + VAPID subscription and stores it
 * server-side (e.g. a `push_subscriptions` table + an Edge Function triggered on `notifications` insert),
 * or a native push channel for a mobile app — the rest of the app doesn't need to change.
 */
export interface PushChannel {
  readonly id: string;
  isSupported(): boolean;
  permission(): NotificationPermission | "unsupported";
  requestPermission(): Promise<boolean>;
  deliver(n: AppNotification, onClick?: () => void): void;
}

export const browserChannel: PushChannel = {
  id: "browser",
  isSupported: () => typeof window !== "undefined" && "Notification" in window,
  permission: () => (browserChannel.isSupported() ? Notification.permission : "unsupported"),
  async requestPermission() {
    if (!browserChannel.isSupported()) return false;
    return (await Notification.requestPermission()) === "granted";
  },
  deliver(n, onClick) {
    if (browserChannel.permission() !== "granted") return;
    const note = new Notification(n.title, { body: n.body, tag: n.id, icon: "/favicon.svg" });
    note.onclick = () => {
      window.focus();
      onClick?.();
      note.close();
    };
  },
};
