import { ArrowRight, Flame, Leaf, PiggyBank, Plus, ShoppingBasket, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { CategoryTile, EmptyState, ShareBar, StatusBadge } from "@/components/requests/bits";
import { JoinDialog } from "@/components/requests/JoinDialog";
import { RequestCard, RequestCardSkeleton } from "@/components/requests/RequestCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { useSession } from "@/context/session";
import { useRequests } from "@/hooks/queries";
import { useNow } from "@/hooks/useNow";
import { formatNumber, formatUnits } from "@/i18n/format";
import { PLACEHOLDER_KEYS } from "@/lib/placeholders";
import { isActive, myParticipation } from "@/lib/share-math";
import { activityStats, myCost } from "@/lib/stats";
import { firstName, formatMoney, isUrgent, timeLeft } from "@/lib/utils";
import type { RequestView } from "@/types";

const QUICK = [
  { key: "bread", emoji: "🍞" },
  { key: "milk", emoji: "🥛" },
  { key: "coffee", emoji: "☕" },
  { key: "fruit", emoji: "🍉" },
  { key: "office", emoji: "📎" },
] as const;

function greetingKey() {
  const h = new Date().getHours();
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

export function DashboardPage() {
  const { t } = useTranslation();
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
        <div className="pointer-events-none absolute -end-10 -top-16 size-64 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute start-1/3 -bottom-20 size-56 rounded-full bg-yellow-300/20 blur-3xl" />
        <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="text-sm font-medium text-white/80">
              {t(`dashboard.greeting_${greetingKey()}`, { name: firstName(user.full_name) })}
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{t("dashboard.heroTitle")}</h1>
            <p className="mt-2 max-w-lg text-white/85">{t("dashboard.heroBody", { space: space.name })}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {QUICK.map((q) => (
                <Link
                  key={q.key}
                  to={`/new?template=${q.key}`}
                  className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium backdrop-blur transition hover:bg-white/25"
                >
                  {q.emoji} {t(`dashboard.quick.${q.key}`)}
                </Link>
              ))}
              <Button asChild className="bg-white text-emerald-700 shadow-none hover:bg-white/90">
                <Link to="/new">
                  <Plus /> {t("nav.create")}
                </Link>
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-96">
            <HeroStat icon={<PiggyBank className="size-4" />} label={t("dashboard.statSaved")} value={formatMoney(stats.saved)} />
            <HeroStat
              icon={<ShoppingBasket className="size-4" />}
              label={t("dashboard.statActive")}
              value={formatNumber(stats.active.length)}
            />
            <HeroStat icon={<Leaf className="size-4" />} label={t("dashboard.statShared")} value={formatNumber(stats.completed.length)} />
          </div>
        </div>
      </section>

      {/* Ending soon */}
      {endingSoon.length > 0 && (
        <section>
          <SectionTitle
            icon={<Flame className="size-5 text-orange-500" />}
            title={t("dashboard.endingSoon")}
            subtitle={t("dashboard.endingSoonSub")}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            {endingSoon.map((r) => (
              <Card
                key={r.id}
                className="flex items-center gap-4 border-orange-200 bg-orange-50/60 p-4 dark:border-orange-900 dark:bg-orange-950/30"
              >
                <CategoryTile category={r.category} image={r.image_url} className="size-12" iconClass="size-6" />
                <div className="min-w-0 flex-1">
                  <Link to={`/requests/${r.id}`} className="block truncate font-semibold hover:underline" dir="auto">
                    {r.item_name}
                  </Link>
                  <div className="text-sm text-muted-foreground">
                    {t("dashboard.unitsLeft", { units: formatUnits(r.remaining_units, r.share_mode, r.unit_label) })} ·{" "}
                    <span className="font-medium text-orange-600 dark:text-orange-400">{timeLeft(r.deadline, now)}</span>
                  </div>
                </div>
                <Button size="sm" onClick={() => setJoining(r)}>
                  {t("common.join")}
                </Button>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Your active */}
      {myActive.length > 0 && (
        <section>
          <SectionTitle
            title={t("dashboard.yourActive")}
            subtitle={t("dashboard.yourActiveSub")}
            link={{ to: "/activity", label: t("dashboard.allActivity") }}
          />
          <div className="scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {myActive.map((r) => (
              <Link key={r.id} to={`/requests/${r.id}`} className="w-72 shrink-0 snap-start">
                <Card className="h-full p-4 transition hover:shadow-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold" dir="auto">
                      {r.item_name}
                    </span>
                    <StatusBadge status={r.status} />
                  </div>
                  <ShareBar participants={r.participants} totalUnits={r.total_units} highlightUserId={user.id} className="mt-3" />
                  <div className="mt-2.5 flex justify-between gap-2 text-sm">
                    <span className="text-muted-foreground">
                      {t("dashboard.yourShare")}{" "}
                      <b className="text-foreground">{formatUnits(myParticipation(r, user.id)!.units, r.share_mode, r.unit_label)}</b>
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
        <SectionTitle
          icon={<Sparkles className="size-5 text-primary" />}
          title={t("dashboard.openForSharing")}
          subtitle={t("dashboard.openForSharingSub")}
          link={{ to: "/explore", label: t("dashboard.exploreAll") }}
        />
        {isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {PLACEHOLDER_KEYS.slice(0, 6).map((key) => (
              <RequestCardSkeleton key={key} />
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
            title={t("dashboard.emptyTitle")}
            description={t("dashboard.emptyBody")}
            action={
              <Button asChild>
                <Link to="/new">
                  <Plus /> {t("nav.create")}
                </Link>
              </Button>
            }
          />
        )}
      </section>

      <JoinDialog
        request={joining && (data?.find((r) => r.id === joining.id) ?? joining)}
        open={!!joining}
        onOpenChange={(o) => !o && setJoining(null)}
      />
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

export function SectionTitle({
  title,
  subtitle,
  icon,
  link,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  link?: { to: string; label: string };
}) {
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
          {link.label} <ArrowRight className="size-4 rtl:-scale-x-100" />
        </Link>
      )}
    </div>
  );
}
