import {
  AlarmClock,
  Ban,
  BellOff,
  CheckCheck,
  CircleCheck,
  Hourglass,
  type LucideIcon,
  MessageCircle,
  PartyPopper,
  ShoppingBag,
  Sparkles,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { EmptyState, MemberAvatar, PageHeader } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/radix";
import { useMarkAllRead, useMarkRead, useMembers, useNotifications } from "@/hooks/queries";
import { formatNumber } from "@/i18n/format";
import { type DayGroup, groupByDay } from "@/lib/notification-groups";
import { renderNotification } from "@/lib/notifications";
import { PLACEHOLDER_KEYS } from "@/lib/placeholders";
import { cn, timeAgo } from "@/lib/utils";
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
};

const GROUP_LABEL: Record<DayGroup, string> = {
  today: "notifications.today",
  yesterday: "notifications.yesterday",
  earlier: "notifications.earlier",
};

export function NotificationsPage() {
  const { t } = useTranslation();
  const { data, isPending } = useNotifications();
  const { data: members } = useMembers();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const people = useMemo(() => new Map(members?.map((m) => [m.id, m])), [members]);
  const list = (data ?? []).filter((n) => filter === "all" || !n.read);
  const unread = data?.filter((n) => !n.read).length ?? 0;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t("notifications.title")}
        description={unread ? t("notifications.unreadSummary", { count: unread }) : t("notifications.caughtUp")}
        actions={
          <Button variant="outline" size="sm" disabled={!unread || markAll.isPending} onClick={() => markAll.mutate()}>
            <CheckCheck /> {t("notifications.markAll")}
          </Button>
        }
      />
      <Tabs value={filter} onValueChange={(v) => setFilter(v as "all" | "unread")} className="mb-5">
        <TabsList>
          <TabsTrigger value="all">{t("notifications.all")}</TabsTrigger>
          <TabsTrigger value="unread">
            {t("notifications.unread")}{" "}
            {unread > 0 && <span className="rounded-full bg-orange-500 px-1.5 text-[11px] text-white">{formatNumber(unread)}</span>}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {isPending ? (
        <div className="space-y-2">
          {PLACEHOLDER_KEYS.slice(0, 5).map((key) => (
            <Skeleton key={key} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : list.length ? (
        <div className="space-y-6">
          {groupByDay(list).map((g) => (
            <section key={g.group}>
              <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t(GROUP_LABEL[g.group])}</h2>
              <Card className="divide-y overflow-hidden">
                {g.items.map((n) => {
                  const { icon: Icon, cls } = ICONS[n.type];
                  const actor = n.actor_id ? people.get(n.actor_id) : undefined;
                  const { title, body } = renderNotification(n, t);
                  return (
                    <button
                      type="button"
                      key={n.id}
                      data-testid="notification-item"
                      data-type={n.type}
                      onClick={() => {
                        if (!n.read) markRead.mutate(n.id);
                        if (n.request_id) navigate(`/requests/${n.request_id}`);
                      }}
                      className={cn(
                        "flex w-full cursor-pointer gap-3.5 px-4 py-4 text-start transition hover:bg-muted/60",
                        !n.read && "bg-primary/[0.04]",
                      )}
                    >
                      <div className="relative shrink-0">
                        {actor ? (
                          <MemberAvatar profile={actor} className="size-10 text-xs" />
                        ) : (
                          <div className={cn("grid size-10 place-items-center rounded-full", cls)}>
                            <Icon className="size-5" />
                          </div>
                        )}
                        {actor && (
                          <span
                            className={cn("absolute -end-1 -bottom-1 grid size-5 place-items-center rounded-full ring-2 ring-card", cls)}
                          >
                            <Icon className="size-3" />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <span className={cn("text-sm", n.read ? "font-medium" : "font-semibold")}>{title}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(n.created_at)}</span>
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">{body}</p>
                      </div>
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
