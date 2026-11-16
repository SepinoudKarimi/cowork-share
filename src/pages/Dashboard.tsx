import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Flame, Leaf, PiggyBank, Plus, ShoppingBasket, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { CategoryTile, EmptyState, ShareBar, StatusBadge, useNow } from "@/components/requests/bits";
import { RequestCard, RequestCardSkeleton } from "@/components/requests/RequestCard";
import { JoinDialog } from "@/components/requests/JoinDialog";
import { useSession } from "@/context/session";
import { useRequests } from "@/hooks/queries";
import { formatUnits, isActive, myParticipation } from "@/lib/share-math";
import { activityStats, myCost } from "@/lib/stats";
import { firstName, formatMoney, isUrgent, timeLeft } from "@/lib/utils";
import type { RequestView } from "@/types";

const QUICK = [
  { key: "bread", label: "Bread", emoji: "🍞" },
  { key: "milk", label: "Milk", emoji: "🥛" },
  { key: "coffee", label: "Coffee beans", emoji: "☕" },
  { key: "fruit", label: "Fruit", emoji: "🍉" },
  { key: "office", label: "Office supplies", emoji: "📎" },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function DashboardPage() {
  const { user, space } = useSession();
  const { data, isPending } = useRequests();
  const now = useNow();
  const [joining, setJoining] = useState<RequestView | null>(null);

  const { joinable, endingSoon, myActive, stats } = useMemo(() => {
    const list = data ?? [];
    const joinable = list
      .filter((r) => r.status === "open" && !myParticipation(r, user.id) && new Date(r.deadline).getTime() > now)
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
    return {
      joinable,
      endingSoon: joinable.filter((r) => isUrgent(r.deadline, now)),
      myActive: list.filter((r) => isActive(r) && myParticipation(r, user.id)).sort((a, b) => a.deadline.localeCompare(b.deadline)),
      stats: activityStats(list, user.id),
    };
  }, [data, user.id, now]);

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-500 via-emerald-500 to-teal-600 p-6 text-white shadow-xl shadow-emerald-500/20 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-10 size-64 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 left-1/3 size-56 rounded-full bg-yellow-300/20 blur-3xl" />
        <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="text-sm font-medium text-white/80">
              {greeting()}, {firstName(user.full_name)} 👋
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Need just half of something?</h1>
            <p className="mt-2 max-w-lg text-white/85">Start a request and split it with the people at {space.name}. It takes about ten seconds.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {QUICK.map((q) => (
                <Link
                  key={q.key}
                  to={`/new?template=${q.key}`}
                  className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium backdrop-blur transition hover:bg-white/25"
                >
                  {q.emoji} {q.label}
                </Link>
              ))}
              <Button asChild className="bg-white text-emerald-700 shadow-none hover:bg-white/90">
                <Link to="/new">
                  <Plus /> Create request
                </Link>
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-96">
            <HeroStat icon={<PiggyBank className="size-4" />} label="You saved" value={formatMoney(stats.saved)} />
            <HeroStat icon={<ShoppingBasket className="size-4" />} label="Active" value={String(stats.active.length)} />
            <HeroStat icon={<Leaf className="size-4" />} label="Items shared" value={String(stats.completed.length)} />
          </div>
        </div>
      </section>

      {/* Ending soon */}
      {endingSoon.length > 0 && (
        <section>
          <SectionTitle icon={<Flame className="size-5 text-orange-500" />} title="Ending soon" subtitle="Last chance to grab a share" />
          <div className="grid gap-3 sm:grid-cols-2">
            {endingSoon.map((r) => (
              <Card key={r.id} className="flex items-center gap-4 border-orange-200 bg-orange-50/60 p-4 dark:border-orange-900 dark:bg-orange-950/30">
                <CategoryTile category={r.category} image={r.image_url} className="size-12" iconClass="size-6" />
                <div className="min-w-0 flex-1">
                  <Link to={`/requests/${r.id}`} className="block truncate font-semibold hover:underline">
                    {r.item_name}
                  </Link>
                  <div className="text-sm text-muted-foreground">
                    {formatUnits(r.remaining_units, r.share_mode, r.unit_label)} left ·{" "}
                    <span className="font-medium text-orange-600 dark:text-orange-400">{timeLeft(r.deadline, now)}</span>
                  </div>
                </div>
                <Button size="sm" onClick={() => setJoining(r)}>
                  Join
                </Button>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Your active */}
      {myActive.length > 0 && (
        <section>
          <SectionTitle title="Your active shares" subtitle="Requests you created or joined" link={{ to: "/activity", label: "All activity" }} />
          <div className="scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {myActive.map((r) => (
              <Link key={r.id} to={`/requests/${r.id}`} className="w-72 shrink-0 snap-start">
                <Card className="h-full p-4 transition hover:shadow-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">{r.item_name}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <ShareBar participants={r.participants} totalUnits={r.total_units} highlightUserId={user.id} className="mt-3" />
                  <div className="mt-2.5 flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      Your share: <b className="text-foreground">{formatUnits(myParticipation(r, user.id)!.units, r.share_mode, r.unit_label)}</b>
                    </span>
                    <span className="font-semibold">{formatMoney(myCost(r, user.id))}</span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Open to join */}
      <section>
        <SectionTitle icon={<Sparkles className="size-5 text-primary" />} title="Open for sharing" subtitle="Join a purchase and pay only for your part" link={{ to: "/explore", label: "Explore all" }} />
        {isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <RequestCardSkeleton key={i} />
            ))}
          </div>
        ) : joinable.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {joinable.slice(0, 6).map((r) => (
              <RequestCard key={r.id} request={r} onJoin={setJoining} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<ShoppingBasket />}
            title="Nothing to join right now"
            description="Be the first! Post something you'd like to split and your coworkers will get a notification."
            action={
              <Button asChild>
                <Link to="/new">
                  <Plus /> Create request
                </Link>
              </Button>
            }
          />
        )}
      </section>

      <JoinDialog request={joining && (data?.find((r) => r.id === joining.id) ?? joining)} open={!!joining} onOpenChange={(o) => !o && setJoining(null)} />
    </div>
  );
}

function HeroStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/15 p-3 backdrop-blur">
      <div className="flex items-center gap-1.5 text-xs text-white/80">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{value}</div>
    </div>
  );
}

export function SectionTitle({ title, subtitle, icon, link }: { title: string; subtitle?: string; icon?: React.ReactNode; link?: { to: string; label: string } }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          {icon}
          {title}
        </h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {link && (
        <Link to={link.to} className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline">
          {link.label} <ArrowRight className="size-4" />
        </Link>
      )}
    </div>
  );
}
