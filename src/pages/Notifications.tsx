import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  AlarmClock,
  Ban,
  BellOff,
  CheckCheck,
  CircleCheck,
  Hourglass,
  Inbox,
  type LucideIcon,
  MessageCircle,
  MoonStar,
  PartyPopper,
  Settings2,
  ShieldCheck,
  ShieldX,
  ShoppingBag,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { EmptyState, PageHeader } from "@/components/requests/bits";
import { SpaceAvatar } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { useMarkAllRead, useMarkRead, useNotifications, useSpaces } from "@/hooks/queries";
import { formatNumber, timeAgo } from "@/i18n/format";
import { type DayGroup, groupByDay } from "@/lib/notification-groups";
import { notificationTarget } from "@/lib/notification-links";
import { renderNotification } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import type { NotificationType } from "@/types";

const ICONS: Record<NotificationType, { icon: LucideIcon; cls: string }> = {
  new_request: { icon: Sparkles, cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  joined: { icon: UserPlus, cls: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
  left: { icon: UserMinus, cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
  fully_matched: { icon: PartyPopper, cls: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
  purchasing: { icon: ShoppingBag, cls: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
  purchase_confirmed: { icon: CircleCheck, cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  cancelled: { icon: Ban, cls: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" },
  expired: { icon: Hourglass, cls: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  deadline_soon: { icon: AlarmClock, cls: "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300" },
  message: { icon: MessageCircle, cls: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" },
  member_joined: { icon: UserCheck, cls: "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300" },
  join_request: { icon: UserPlus, cls: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  join_approved: { icon: ShieldCheck, cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  join_rejected: { icon: ShieldX, cls: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" },
  role_changed: { icon: Settings2, cls: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
  member_removed: { icon: UserX, cls: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" },
  digest: { icon: Inbox, cls: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
};

const GROUP_LABEL: Record<DayGroup, string> = {
  today: "notifications.today",
  yesterday: "notifications.yesterday",
  earlier: "notifications.earlier",
};

const FILTERS = ["all", "unread", "important"] as const;

export function NotificationsPage() {
  const { t } = useTranslation();
  const { data = [] } = useNotifications();
  const { data: spaces = [] } = useSpaces();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const navigate = useNavigate();
  const { filter, space } = useSearch({ from: "/_app/notifications" });
  const setSearch = (patch: { filter?: (typeof FILTERS)[number]; space?: string | undefined }) =>
    void navigate({ to: "/notifications", search: (p) => ({ ...p, ...patch }), replace: true });

  const inSpace = data.filter((n) => !space || n.space_id === space);
  const list = inSpace.filter((n) => (filter === "unread" ? !n.read : filter === "important" ? n.priority !== "discovery" : true));
  const unread = inSpace.filter((n) => !n.read).length;
  const unreadBySpace = new Map<string, number>();
  for (const n of data) if (!n.read && n.space_id) unreadBySpace.set(n.space_id, (unreadBySpace.get(n.space_id) ?? 0) + 1);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t("notifications.title")}
        description={unread ? t("notifications.unreadSummary", { count: unread }) : t("notifications.caughtUp")}
        actions={
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => void navigate({ to: "/settings", hash: "notifications" })}>
              <Settings2 /> {t("notifications.preferences")}
            </Button>
            <Button variant="outline" size="sm" disabled={!unread || markAll.isPending} onClick={() => markAll.mutate(space)}>
              <CheckCheck /> {t("notifications.markAll")}
            </Button>
          </div>
        }
      />

      <div className="mb-5 space-y-3">
        <fieldset className="flex gap-1 rounded-full bg-muted p-1 sm:inline-flex">
          <legend className="sr-only">{t("notifications.show")}</legend>
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setSearch({ filter: f })}
              className={cn(
                "flex-1 cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-medium transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                filter === f ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`notifications.${f}`)}
              {f === "unread" && unread > 0 && (
                <span className="ms-1.5 rounded-full bg-orange-500 px-1.5 text-[11px] text-white">{formatNumber(unread)}</span>
              )}
            </button>
          ))}
        </fieldset>
        {spaces.length > 1 && (
          <fieldset className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <legend className="sr-only">{t("activity.filterSpace")}</legend>
            <SpacePill active={!space} onClick={() => setSearch({ space: undefined })}>
              {t("spaces.allSpaces")}
            </SpacePill>
            {spaces.map((s) => (
              <SpacePill key={s.id} active={space === s.id} onClick={() => setSearch({ space: s.id })} testId={`notif-space-${s.id}`}>
                <SpaceAvatar space={s} className="size-5 rounded-md text-xs" /> <bdi>{s.name}</bdi>
                {(unreadBySpace.get(s.id) ?? 0) > 0 && (
                  <span className="rounded-full bg-orange-500 px-1.5 text-[11px] text-white">
                    {formatNumber(unreadBySpace.get(s.id) ?? 0)}
                  </span>
                )}
              </SpacePill>
            ))}
          </fieldset>
        )}
      </div>

      {list.length ? (
        <div className="space-y-6">
          {groupByDay(list).map((g) => (
            <section key={g.group} aria-labelledby={`group-${g.group}`}>
              <h2 id={`group-${g.group}`} className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {t(GROUP_LABEL[g.group])}
              </h2>
              <Card className="divide-y overflow-hidden">
                {g.items.map((n) => {
                  const { icon: Icon, cls } = ICONS[n.type] ?? ICONS.message;
                  const { title, body, space: spaceName } = renderNotification(n, t);
                  const target = notificationTarget(n);
                  return (
                    <button
                      type="button"
                      key={n.id}
                      data-testid="notification-item"
                      data-type={n.type}
                      data-space={n.space_id ?? ""}
                      onClick={() => {
                        if (!n.read) markRead.mutate(n.id);
                        // biome-ignore lint/suspicious/noExplicitAny: target is a typed union of route links
                        if (target) void navigate(target as any);
                      }}
                      className={cn(
                        "flex w-full cursor-pointer gap-3.5 px-4 py-4 text-start transition hover:bg-muted/60",
                        !n.read && "bg-primary/[0.04]",
                      )}
                    >
                      <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", cls)} aria-hidden>
                        <Icon className="size-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-3">
                          <span className={cn("text-sm", n.read ? "font-medium" : "font-semibold")}>{title}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(n.created_at)}</span>
                        </span>
                        <span className="mt-0.5 block text-sm text-muted-foreground">{body}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {spaceName && (
                            <span className="rounded-full border px-2 py-0.5">
                              <bdi>{spaceName}</bdi>
                            </span>
                          )}
                          {n.silent && (
                            <span className="flex items-center gap-1">
                              <MoonStar className="size-3" aria-hidden /> {t("notifications.quietDelivered")}
                            </span>
                          )}
                        </span>
                      </span>
                      {!n.read && (
                        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-orange-500">
                          <span className="sr-only">{t("notifications.unreadDot")}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </Card>
            </section>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<BellOff />}
          title={filter === "unread" ? t("notifications.emptyUnreadTitle") : t("notifications.emptyTitle")}
          description={t("notifications.emptyBody")}
        />
      )}
    </div>
  );
}

function SpacePill({ active, testId, className, ...props }: React.ComponentProps<"button"> & { active: boolean; testId?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-testid={testId}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        active ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
