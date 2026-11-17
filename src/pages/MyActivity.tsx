import { ChevronRight, History, Leaf, PiggyBank, Plus, ShoppingBag, Users, Wallet } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { AvatarStack, CategoryTile, EmptyState, PageHeader, ShareBar, StatusBadge } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/radix";
import { useSession } from "@/context/session";
import { useRequests } from "@/hooks/queries";
import { formatNumber, formatUnits } from "@/i18n/format";
import { PLACEHOLDER_KEYS } from "@/lib/placeholders";
import { isActive, myParticipation } from "@/lib/share-math";
import { activityStats, myCost } from "@/lib/stats";
import { formatDeadline, formatMoney, timeAgo } from "@/lib/utils";
import type { RequestView } from "@/types";

const TABS = ["created", "joined", "pending", "completed", "history"] as const;
type TabKey = (typeof TABS)[number];

export function MyActivityPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const { data, isPending } = useRequests();
  const [params, setParams] = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get("tab") ?? "") ? (params.get("tab") as TabKey) : "created";

  const { stats, lists } = useMemo(() => {
    const all = data ?? [];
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
  }, [data, user.id]);

  return (
    <div>
      <PageHeader title={t("activity.title")} description={t("activity.description")} />

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {isPending ? (
          PLACEHOLDER_KEYS.slice(0, 4).map((key) => <Skeleton key={key} className="h-24 rounded-2xl" />)
        ) : (
          <>
            <StatCard
              icon={<PiggyBank />}
              label={t("activity.totalSaved")}
              value={formatMoney(stats.saved)}
              hint={
                stats.pendingSavings ? t("activity.pendingSavings", { amount: formatMoney(stats.pendingSavings) }) : t("activity.vsAlone")
              }
              accent
              testId="total-saved"
            />
            <StatCard
              icon={<Wallet />}
              label={t("activity.spent")}
              value={formatMoney(stats.spent)}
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

      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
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
                      <Link to="/explore">{t("activity.exploreRequests")}</Link>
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

function ActivityRow({ r, userId }: { r: RequestView; userId: string }) {
  const { t } = useTranslation();
  const mine = myParticipation(r, userId)!;
  const cost = myCost(r, userId);
  return (
    <Link to={`/requests/${r.id}`} data-testid={`activity-row-${r.id}`}>
      <Card className="flex items-center gap-4 p-4 transition hover:shadow-md">
        <CategoryTile category={r.category} image={r.image_url} className="size-12 shrink-0" iconClass="size-6" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold" dir="auto">
              {r.item_name}
            </span>
            <StatusBadge status={r.status} />
            {r.creator_id === userId && <span className="text-xs text-muted-foreground">{t("activity.createdByYou")}</span>}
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
          <div className="font-semibold tabular-nums">{formatMoney(cost)}</div>
          <div className="text-xs text-muted-foreground">{formatUnits(mine.units, r.share_mode, r.unit_label)}</div>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
      </Card>
    </Link>
  );
}
