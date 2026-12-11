import { Link } from "@tanstack/react-router";
import { ArrowRight, Bell, CalendarClock, Compass, Leaf, PiggyBank, Plus, ShoppingBasket, Sparkles, Ticket, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CategoryTile } from "@/components/requests/bits";
import { JoinDialog } from "@/components/requests/JoinDialog";
import { RequestCard } from "@/components/requests/RequestCard";
import { SpaceAvatar, SpaceChip } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { useAllRequests, useNotifications, useSession, useSpaces } from "@/hooks/queries";
import { useNow } from "@/hooks/useNow";
import { formatDeadline, formatMoney, formatMoneyByCurrency, formatNumber, timeAgo, timeLeft } from "@/i18n/format";
import { renderNotification } from "@/lib/notifications";
import { isActive, myParticipation } from "@/lib/share-math";
import { activityStats, attentionItems } from "@/lib/stats";
import { cn, firstName } from "@/lib/utils";
import type { RequestView } from "@/types";

function greetingKey() {
  const h = new Date().getHours();
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

export function GlobalDashboardPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const { data: spaces = [] } = useSpaces();
  const { data: requests = [] } = useAllRequests();
  const { data: notifications = [] } = useNotifications();
  const now = useNow();
  const [joining, setJoining] = useState<RequestView | null>(null);
  const live = spaces.filter((s) => !s.archived_at);

  const { stats, attention, deadlines, opportunities } = useMemo(() => {
    const mineActive = requests.filter((r) => isActive(r) && myParticipation(r, user.id));
    return {
      stats: activityStats(requests, user.id),
      attention: attentionItems(requests, user.id, now),
      deadlines: mineActive
        .filter((r) => r.status === "open" || r.status === "fully_matched")
        .sort((a, b) => a.deadline.localeCompare(b.deadline))
        .slice(0, 5),
      opportunities: requests
        .filter((r) => r.status === "open" && r.remaining_units > 0 && !myParticipation(r, user.id) && new Date(r.deadline).getTime() > now)
        .sort((a, b) => a.deadline.localeCompare(b.deadline))
        .slice(0, 6),
    };
  }, [requests, user.id, now]);
  const joinRequests = live.filter((s) => s.pending_join_requests > 0);

  if (live.length === 0) return <Onboarding name={firstName(user.full_name)} hasArchived={spaces.length > 0} />;

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-600 p-6 text-white shadow-lg shadow-emerald-800/15 ring-1 ring-white/10 sm:p-8">
        <div className="pointer-events-none absolute -end-10 -top-16 size-64 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="text-sm font-medium text-white/85">
              {t(`dashboard.greeting_${greetingKey()}`, { name: firstName(user.full_name) })}
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{t("dashboard.globalTitle")}</h1>
            <p className="mt-2 max-w-lg text-white/90">{t("dashboard.globalBody", { count: live.length })}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button asChild className="bg-white text-emerald-800 shadow-none hover:bg-white/90">
                <Link to="/new">
                  <Plus /> {t("nav.create")}
                </Link>
              </Button>
              <Button asChild variant="ghost" className="text-white hover:bg-white/15 hover:text-white">
                <Link to="/spaces/new">
                  <Sparkles /> {t("spaces.create")}
                </Link>
              </Button>
              <Button asChild variant="ghost" className="text-white hover:bg-white/15 hover:text-white">
                <Link to="/join">
                  <Ticket /> {t("spaces.joinWithCode")}
                </Link>
              </Button>
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-[26rem]">
            <HeroStat
              icon={<PiggyBank className="size-4" />}
              label={t("dashboard.statSaved")}
              value={formatMoneyByCurrency(stats.saved, live[0]?.currency)}
            />
            <HeroStat
              icon={<ShoppingBasket className="size-4" />}
              label={t("dashboard.statActive")}
              value={formatNumber(stats.active.length)}
            />
            <HeroStat icon={<Leaf className="size-4" />} label={t("dashboard.statShared")} value={formatNumber(stats.completed.length)} />
          </dl>
        </div>
      </section>

      {/* Needs attention */}
      {(attention.length > 0 || joinRequests.length > 0) && (
        <section aria-labelledby="attention-title">
          <SectionTitle id="attention-title" title={t("dashboard.attentionTitle")} subtitle={t("dashboard.attentionSub")} />
          <ul className="grid gap-3 sm:grid-cols-2">
            {joinRequests.map((s) => (
              <li key={s.id}>
                <AttentionCard
                  to={{ to: "/spaces/$spaceId/members", params: { spaceId: s.id } }}
                  icon={<UserPlus className="size-5" />}
                  title={t("dashboard.attention.joinRequests", { count: s.pending_join_requests })}
                  meta={<SpaceChip space={s} />}
                />
              </li>
            ))}
            {attention.map((a) => (
              <li key={`${a.kind}-${a.request.id}`}>
                <AttentionCard
                  to={{ to: "/spaces/$spaceId/requests/$requestId", params: { spaceId: a.request.space_id, requestId: a.request.id } }}
                  icon={<CategoryTile category={a.request.category} className="size-10 rounded-xl" iconClass="size-5" />}
                  title={t(`dashboard.attention.${a.kind}`, {
                    item: a.request.item_name,
                    amount: a.cents != null ? formatMoney(a.cents, a.request.currency) : "",
                    time: timeLeft(a.request.deadline, now),
                  })}
                  meta={<SpaceChip space={a.request.space} />}
                  urgent={a.kind === "endingSoon" || a.kind === "confirmPurchase"}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* My Spaces */}
      <section aria-labelledby="spaces-title">
        <SectionTitle id="spaces-title" title={t("spaces.mySpaces")} link={{ to: "/spaces", label: t("spaces.manage") }} />
        <ul className="scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 lg:grid-cols-3">
          {live.map((s) => (
            <li key={s.id} className="w-64 shrink-0 snap-start sm:w-auto">
              <Link
                to="/spaces/$spaceId/dashboard"
                params={{ spaceId: s.id }}
                className="block h-full rounded-2xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                data-testid={`space-card-${s.id}`}
              >
                <Card className="flex h-full items-center gap-3 p-4 transition hover:shadow-md">
                  <SpaceAvatar space={s} className="size-12 text-2xl" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      <bdi>{s.name}</bdi>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t(`roles.${s.role}`)} · {t("common.members", { count: s.member_count })}
                    </p>
                    <p className="mt-1 text-xs font-medium text-primary">{t("spaces.openCount", { count: s.open_requests })}</p>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        {/* Opportunities across Spaces */}
        <section aria-labelledby="opps-title" className="min-w-0">
          <SectionTitle
            id="opps-title"
            icon={<Sparkles className="size-5 text-primary" />}
            title={t("dashboard.openForSharing")}
            subtitle={t("dashboard.acrossSpaces")}
          />
          {opportunities.length ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {opportunities.map((r) => (
                <RequestCard key={r.id} request={r} onJoin={setJoining} showSpace />
              ))}
            </div>
          ) : (
            <Card className="p-6 text-center text-sm text-muted-foreground">{t("dashboard.nothingOpen")}</Card>
          )}
        </section>

        <aside className="space-y-8">
          <section aria-labelledby="deadlines-title">
            <SectionTitle
              id="deadlines-title"
              icon={<CalendarClock className="size-5 text-orange-500" />}
              title={t("dashboard.upcoming")}
            />
            {deadlines.length ? (
              <Card className="divide-y">
                {deadlines.map((r) => (
                  <Link
                    key={r.id}
                    to="/spaces/$spaceId/requests/$requestId"
                    params={{ spaceId: r.space_id, requestId: r.id }}
                    className="flex items-center gap-3 p-3 transition hover:bg-muted/50"
                  >
                    <CategoryTile category={r.category} className="size-9 rounded-lg" iconClass="size-4" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" dir="auto">
                        {r.item_name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        <bdi>{r.space.name}</bdi> · {formatDeadline(r.deadline)}
                      </span>
                    </span>
                  </Link>
                ))}
              </Card>
            ) : (
              <p className="text-sm text-muted-foreground">{t("dashboard.noDeadlines")}</p>
            )}
          </section>

          <section aria-labelledby="recent-title">
            <SectionTitle
              id="recent-title"
              icon={<Bell className="size-5 text-primary" />}
              title={t("dashboard.recent")}
              link={{ to: "/notifications", label: t("dashboard.seeAll") }}
            />
            <Card className="divide-y">
              {notifications.slice(0, 4).map((n) => {
                const { title, space } = renderNotification(n, t);
                return (
                  <div key={n.id} className="p-3 text-sm">
                    <p className={cn("line-clamp-2", !n.read && "font-semibold")}>{title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {space && (
                        <>
                          <bdi>{space}</bdi> ·{" "}
                        </>
                      )}
                      {timeAgo(n.created_at)}
                    </p>
                  </div>
                );
              })}
              {notifications.length === 0 && <p className="p-3 text-sm text-muted-foreground">{t("notifications.emptyTitle")}</p>}
            </Card>
          </section>
        </aside>
      </div>

      <JoinDialog
        request={joining && (requests.find((r) => r.id === joining.id) ?? joining)}
        open={!!joining}
        onOpenChange={(o) => !o && setJoining(null)}
      />
    </div>
  );
}

/** First-run experience: explains the idea and offers the three ways in. */
function Onboarding({ name, hasArchived }: { name: string; hasArchived: boolean }) {
  const { t } = useTranslation();
  const steps = ["create", "invite", "share"] as const;
  return (
    <div className="mx-auto max-w-3xl space-y-8 py-4" data-testid="onboarding">
      <div className="text-center">
        <p className="text-sm font-medium text-primary">{t("onboarding.hello", { name })}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{t("onboarding.title")}</h1>
        <p className="mx-auto mt-3 max-w-xl text-muted-foreground">{t("onboarding.body")}</p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s}>
            <Card className="h-full p-4">
              <span className="grid size-8 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {formatNumber(i + 1)}
              </span>
              <h2 className="mt-3 font-semibold">{t(`onboarding.steps.${s}.title`)}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t(`onboarding.steps.${s}.body`)}</p>
            </Card>
          </li>
        ))}
      </ol>
      <div className="grid gap-3 sm:grid-cols-3">
        <Button asChild size="lg">
          <Link to="/spaces/new">
            <Plus /> {t("spaces.create")}
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/join">
            <Ticket /> {t("spaces.joinWithCode")}
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/spaces">
            <Compass /> {t("spaces.discover")}
          </Link>
        </Button>
      </div>
      {hasArchived && <p className="text-center text-sm text-muted-foreground">{t("onboarding.archivedHint")}</p>}
    </div>
  );
}

function HeroStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/15 p-3 backdrop-blur">
      <dt className="flex items-center gap-1.5 text-xs text-white/85">
        {icon}
        {label}
      </dt>
      <dd className="mt-1 text-lg leading-tight font-bold tabular-nums sm:text-xl">{value}</dd>
    </div>
  );
}

function AttentionCard({
  to,
  icon,
  title,
  meta,
  urgent,
}: {
  // biome-ignore lint/suspicious/noExplicitAny: typed at the call sites via TanStack Router link options
  to: { to: any; params: any };
  icon: React.ReactNode;
  title: string;
  meta: React.ReactNode;
  urgent?: boolean;
}) {
  return (
    <Link {...to} className="block rounded-2xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
      <Card
        className={cn(
          "flex items-center gap-3 p-3.5 transition hover:shadow-md",
          urgent && "border-orange-200 bg-orange-50/60 dark:border-orange-900 dark:bg-orange-950/30",
        )}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-primary">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{title}</span>
          <span className="mt-1 block">{meta}</span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden />
      </Card>
    </Link>
  );
}

export function SectionTitle({
  id,
  title,
  subtitle,
  icon,
  link,
}: {
  id?: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  // biome-ignore lint/suspicious/noExplicitAny: plain path links
  link?: { to: any; label: string };
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 id={id} className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          {icon}
          {title}
        </h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {link && (
        <Link to={link.to} className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline">
          {link.label} <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden />
        </Link>
      )}
    </div>
  );
}
