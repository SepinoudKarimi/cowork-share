import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRight, History, Leaf, PiggyBank, Plus, Repeat, ShoppingBag, Users, Wallet } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AvatarStack, CategoryTile, EmptyState, PageHeader, ShareBar, StatusBadge } from "@/components/requests/bits";
import { SpaceAvatar, SpaceChip } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/radix";
import { useAllRequests, useSession, useSpaces } from "@/hooks/queries";
import { formatDeadline, formatMoney, formatMoneyByCurrency, formatNumber, formatUnits, timeAgo } from "@/i18n/format";
import { PLACEHOLDER_KEYS } from "@/lib/placeholders";
import { isActive, myParticipation } from "@/lib/share-math";
import { activityStats, myCost } from "@/lib/stats";
import { cn } from "@/lib/utils";
import type { RequestView } from "@/types";

const TABS = ["created", "joined", "pending", "completed", "history"] as const;
type TabKey = (typeof TABS)[number];

export function MyActivityPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const { data, isPending } = useAllRequests();
  const { data: spaces = [] } = useSpaces();
  const { tab, space } = useSearch({ from: "/_app/activity" });
  const navigate = useNavigate({ from: "/activity" });
  const fallbackCurrency = spaces.find((s) => s.id === space)?.currency ?? spaces[0]?.currency;

  const { stats, lists } = useMemo(() => {
    const all = (data ?? []).filter((r) => !space || r.space_id === space);
    const stats = activityStats(all, user.id);
    const byUpdated = (a: RequestView, b: RequestView) => b.updated_at.localeCompare(a.updated_at);
    const mine = stats.mine;
    const lists: Record<TabKey, RequestView[]> = {
      created: mine.filter((r) => r.creator_id === user.id && isActive(r)).sort(byUpdated),
      joined: mine.filter((r) => r.creator_id !== user.id && isActive(r)).sort(byUpdated),
      pending: mine.filter((r) => r.status === "fully_matched" || r.status === "purchasing").sort(byUpdated),
      completed: mine.filter((r) => r.status === "completed").sort(byUpdated),
      history: [...mine].filter((r) => !isActive(r)).sort(byUpdated),
    };
    return { stats, lists };
  }, [data, user.id, space]);

  return (
    <div>
      <PageHeader title={t("activity.title")} description={t("activity.description")} />

      {spaces.length > 1 && (
        <fieldset className="scrollbar-none -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <legend className="sr-only">{t("activity.filterSpace")}</legend>
          <SpaceFilterChip active={!space} onClick={() => void navigate({ search: (p) => ({ ...p, space: undefined }), replace: true })}>
            {t("spaces.allSpaces")}
          </SpaceFilterChip>
          {spaces.map((s) => (
            <SpaceFilterChip
              key={s.id}
              active={space === s.id}
              onClick={() => void navigate({ search: (p) => ({ ...p, space: s.id }), replace: true })}
            >
              <SpaceAvatar space={s} className="size-5 rounded-md text-xs" /> <bdi>{s.name}</bdi>
            </SpaceFilterChip>
          ))}
        </fieldset>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {isPending ? (
          PLACEHOLDER_KEYS.slice(0, 4).map((key) => <Skeleton key={key} className="h-24 rounded-2xl" />)
        ) : (
          <>
            <StatCard
              icon={<PiggyBank />}
              label={t("activity.totalSaved")}
              value={formatMoneyByCurrency(stats.saved, fallbackCurrency)}
              hint={
                Object.keys(stats.pendingSavings).length
                  ? t("activity.pendingSavings", { amount: formatMoneyByCurrency(stats.pendingSavings, fallbackCurrency) })
                  : t("activity.vsAlone")
              }
              accent
              testId="total-saved"
            />
            <StatCard
              icon={<Wallet />}
              label={t("activity.spent")}
              value={formatMoneyByCurrency(stats.spent, fallbackCurrency)}
              hint={t("activity.completedCount", { count: stats.completed.length })}
            />
            <StatCard
              icon={<ShoppingBag />}
              label={t("activity.activeShares")}
              value={formatNumber(stats.active.length)}
              hint={t("activity.awaitingPurchase", { count: lists.pending.length })}
            />
            <StatCard
              icon={<Users />}
              label={t("activity.partners")}
              value={formatNumber(stats.partners)}
              hint={
                <span className="inline-flex items-center gap-1">
                  <Leaf className="size-3" /> {t("activity.lessWaste")}
                </span>
              }
            />
          </>
        )}
      </div>

      <Tabs value={tab} onValueChange={(v) => void navigate({ search: (p) => ({ ...p, tab: v as TabKey }), replace: true })}>
        <TabsList className="mb-5">
          {TABS.map((k) => (
            <TabsTrigger key={k} value={k}>
              {t(`activity.tabs.${k}`)}
              <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground">{formatNumber(lists[k].length)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map((k) => (
          <TabsContent key={k} value={k}>
            {isPending ? (
              <div className="space-y-3">
                {PLACEHOLDER_KEYS.slice(0, 3).map((key) => (
                  <Skeleton key={key} className="h-20 rounded-2xl" />
                ))}
              </div>
            ) : lists[k].length ? (
              <div className="space-y-3">
                {lists[k].map((r) => (
                  <ActivityRow key={r.id} r={r} userId={user.id} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={k === "history" ? <History /> : <ShoppingBag />}
                title={t(`activity.empty.${k}Title`)}
                description={t(`activity.empty.${k}Body`)}
                action={
                  <Button asChild>
                    {k === "joined" ? (
                      <Link to="/">{t("activity.exploreRequests")}</Link>
                    ) : (
                      <Link to="/new">
                        <Plus /> {t("nav.create")}
                      </Link>
                    )}
                  </Button>
                }
              />
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
  accent,
  testId,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: React.ReactNode;
  accent?: boolean;
  testId?: string;
}) {
  return (
    <Card className={accent ? "border-primary/30 bg-gradient-to-br from-primary/10 to-transparent p-4" : "p-4"}>
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground [&_svg]:size-4">
        <span className={accent ? "text-primary" : ""}>{icon}</span>
        {label}
      </div>
      <div className={`mt-1.5 text-2xl font-bold tracking-tight tabular-nums ${accent ? "text-primary" : ""}`} data-testid={testId}>
        {value}
      </div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
}

function SpaceFilterChip({ active, className, ...props }: React.ComponentProps<"button"> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        active ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

function ActivityRow({ r, userId }: { r: RequestView; userId: string }) {
  const { t } = useTranslation();
  const mine = myParticipation(r, userId)!;
  const cost = myCost(r, userId);
  return (
    <Card className="relative flex items-center gap-4 p-4 transition hover:shadow-md" data-testid={`activity-row-${r.id}`}>
      <CategoryTile category={r.category} image={r.image_url} className="size-12 shrink-0" iconClass="size-6" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/spaces/$spaceId/requests/$requestId"
            params={{ spaceId: r.space_id, requestId: r.id }}
            className="truncate font-semibold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none"
            dir="auto"
          >
            {r.item_name}
          </Link>
          <StatusBadge status={r.status} />
          {r.creator_id === userId && <span className="text-xs text-muted-foreground">{t("activity.createdByYou")}</span>}
        </div>
        <div className="mt-1">
          <SpaceChip space={r.space} />
        </div>
        <ShareBar participants={r.participants} totalUnits={r.total_units} highlightUserId={userId} className="mt-2 h-1.5 max-w-xs" />
        <div className="mt-1.5 text-xs text-muted-foreground">
          {isActive(r)
            ? t("activity.deadlineOn", { date: formatDeadline(r.deadline) })
            : t("activity.updated", { time: timeAgo(r.updated_at) })}
          {r.status === "completed" && !mine.has_paid && r.purchaser_id !== userId && (
            <span className="ms-2 font-medium text-orange-600">{t("activity.paymentPending")}</span>
          )}
        </div>
      </div>
      <div className="hidden sm:block">
        <AvatarStack people={r.participants.map((p) => p.profile)} max={3} size="size-6" />
      </div>
      <div className="text-end">
        <div className="font-semibold tabular-nums">{formatMoney(cost, r.currency)}</div>
        <div className="text-xs text-muted-foreground">{formatUnits(mine.units, r.share_mode, r.unit_label)}</div>
      </div>
      {!isActive(r) && r.status !== "cancelled" && (
        <Button asChild variant="ghost" size="icon" className="relative z-10 shrink-0">
          <Link
            to="/spaces/$spaceId/requests/new"
            params={{ spaceId: r.space_id }}
            search={{ repeat: r.id }}
            aria-label={t("details.repeatItem", { item: r.item_name })}
          >
            <Repeat />
          </Link>
        </Button>
      )}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden />
    </Card>
  );
}
