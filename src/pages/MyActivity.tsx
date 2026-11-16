import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, History, Leaf, PiggyBank, Plus, ShoppingBag, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/radix";
import { AvatarStack, CategoryTile, EmptyState, PageHeader, ShareBar, StatusBadge } from "@/components/requests/bits";
import { useSession } from "@/context/session";
import { useRequests } from "@/hooks/queries";
import { formatUnits, isActive, myParticipation } from "@/lib/share-math";
import { activityStats, myCost } from "@/lib/stats";
import { formatDeadline, formatMoney, timeAgo } from "@/lib/utils";
import type { RequestView } from "@/types";

const TABS = [
  { key: "created", label: "Created" },
  { key: "joined", label: "Joined" },
  { key: "pending", label: "Pending purchases" },
  { key: "completed", label: "Completed" },
  { key: "history", label: "History" },
] as const;

export function MyActivityPage() {
  const { user } = useSession();
  const { data, isPending } = useRequests();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "created";

  const { stats, lists } = useMemo(() => {
    const all = data ?? [];
    const stats = activityStats(all, user.id);
    const byUpdated = (a: RequestView, b: RequestView) => b.updated_at.localeCompare(a.updated_at);
    const mine = stats.mine;
    return {
      stats,
      lists: {
        created: mine.filter((r) => r.creator_id === user.id && isActive(r)).sort(byUpdated),
        joined: mine.filter((r) => r.creator_id !== user.id && isActive(r)).sort(byUpdated),
        pending: mine.filter((r) => r.status === "fully_matched" || r.status === "purchasing").sort(byUpdated),
        completed: mine.filter((r) => r.status === "completed").sort(byUpdated),
        history: [...mine].filter((r) => !isActive(r)).sort(byUpdated),
      } as Record<(typeof TABS)[number]["key"], RequestView[]>,
    };
  }, [data, user.id]);

  return (
    <div>
      <PageHeader title="My sharing activity" description="Everything you've created, joined and shared." />

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {isPending ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)
        ) : (
          <>
            <StatCard icon={<PiggyBank />} label="Total saved" value={formatMoney(stats.saved)} hint={stats.pendingSavings ? `+${formatMoney(stats.pendingSavings)} pending` : "vs. buying alone"} accent />
            <StatCard icon={<Wallet />} label="Spent on shares" value={formatMoney(stats.spent)} hint={`${stats.completed.length} completed`} />
            <StatCard icon={<ShoppingBag />} label="Active shares" value={String(stats.active.length)} hint={`${lists.pending.length} awaiting purchase`} />
            <StatCard icon={<Users />} label="People shared with" value={String(stats.partners)} hint={<span className="inline-flex items-center gap-1"><Leaf className="size-3" /> less waste</span>} />
          </>
        )}
      </div>

      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList className="mb-5">
          {TABS.map((t) => (
            <TabsTrigger key={t.key} value={t.key}>
              {t.label}
              <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground">{lists[t.key].length}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map((t) => (
          <TabsContent key={t.key} value={t.key}>
            {isPending ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }, (_, i) => (
                  <Skeleton key={i} className="h-20 rounded-2xl" />
                ))}
              </div>
            ) : lists[t.key].length ? (
              <div className="space-y-3">
                {lists[t.key].map((r) => (
                  <ActivityRow key={r.id} r={r} userId={user.id} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={t.key === "history" ? <History /> : <ShoppingBag />}
                title={EMPTY[t.key].title}
                description={EMPTY[t.key].body}
                action={
                  <Button asChild>
                    <Link to={t.key === "joined" ? "/explore" : "/new"}>{t.key === "joined" ? "Explore requests" : <><Plus /> Create request</>}</Link>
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

const EMPTY = {
  created: { title: "No active requests", body: "Buying something you don't need all of? Post it and split the cost." },
  joined: { title: "You haven't joined anything yet", body: "Browse what your coworkers are buying and grab a share." },
  pending: { title: "No pending purchases", body: "Once a request is fully matched it shows up here until it's bought." },
  completed: { title: "Nothing completed yet", body: "Completed shares and your savings will appear here." },
  history: { title: "No history yet", body: "Completed, cancelled and expired requests are kept here." },
};

function StatCard({ icon, label, value, hint, accent }: { icon: React.ReactNode; label: string; value: string; hint?: React.ReactNode; accent?: boolean }) {
  return (
    <Card className={accent ? "border-primary/30 bg-gradient-to-br from-primary/10 to-transparent p-4" : "p-4"}>
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground [&_svg]:size-4">
        <span className={accent ? "text-primary" : ""}>{icon}</span>
        {label}
      </div>
      <div className={`mt-1.5 text-2xl font-bold tracking-tight tabular-nums ${accent ? "text-primary" : ""}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
}

function ActivityRow({ r, userId }: { r: RequestView; userId: string }) {
  const mine = myParticipation(r, userId)!;
  const cost = myCost(r, userId);
  return (
    <Link to={`/requests/${r.id}`}>
      <Card className="flex items-center gap-4 p-4 transition hover:shadow-md">
        <CategoryTile category={r.category} image={r.image_url} className="size-12 shrink-0" iconClass="size-6" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold">{r.item_name}</span>
            <StatusBadge status={r.status} />
            {r.creator_id === userId && <span className="text-xs text-muted-foreground">· created by you</span>}
          </div>
          <ShareBar participants={r.participants} totalUnits={r.total_units} highlightUserId={userId} className="mt-2 h-1.5 max-w-xs" />
          <div className="mt-1.5 text-xs text-muted-foreground">
            {isActive(r) ? `Deadline ${formatDeadline(r.deadline)}` : `Updated ${timeAgo(r.updated_at)}`}
            {r.status === "completed" && !mine.has_paid && r.purchaser_id !== userId && <span className="ml-2 font-medium text-orange-600">· payment pending</span>}
          </div>
        </div>
        <div className="hidden sm:block">
          <AvatarStack people={r.participants.map((p) => p.profile)} max={3} size="size-6" />
        </div>
        <div className="text-right">
          <div className="font-semibold tabular-nums">{formatMoney(cost)}</div>
          <div className="text-xs text-muted-foreground">{formatUnits(mine.units, r.share_mode, r.unit_label)}</div>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Card>
    </Link>
  );
}
