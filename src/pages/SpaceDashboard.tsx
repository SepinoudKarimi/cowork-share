import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Activity, MapPin, PackageCheck, Plus, ShoppingBasket, Sparkles, UserPlus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AvatarStack, EmptyState, MemberAvatar, StatusBadge } from "@/components/requests/bits";
import { JoinDialog } from "@/components/requests/JoinDialog";
import { RequestCard } from "@/components/requests/RequestCard";
import { InviteDialog } from "@/components/spaces/InviteDialog";
import { SpaceAvatar } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { useActivityFeed, useRequests, useSession, useSpace } from "@/hooks/queries";
import { useNow } from "@/hooks/useNow";
import { formatMoneyByCurrency, formatNumber, timeAgo } from "@/i18n/format";
import { CATEGORIES } from "@/lib/categories";
import { can } from "@/lib/permissions";
import { myParticipation } from "@/lib/share-math";
import { activityStats, popularCategories } from "@/lib/stats";
import type { RequestView } from "@/types";
import { SectionTitle } from "./GlobalDashboard";

const QUICK = [
  { key: "bread", emoji: "🍞" },
  { key: "milk", emoji: "🥛" },
  { key: "coffee", emoji: "☕" },
  { key: "rice", emoji: "🍚" },
  { key: "office", emoji: "📎" },
] as const;

export function SpaceDashboardPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const navigate = useNavigate();
  const { spaceId } = useParams({ from: "/_app/spaces/$spaceId/dashboard" });
  const { welcome } = useSearch({ from: "/_app/spaces/$spaceId/dashboard" });
  const { data: detail } = useSpace(spaceId);
  const { data: requests = [] } = useRequests(spaceId);
  const { data: feed = [] } = useActivityFeed(spaceId);
  const now = useNow();
  const [joining, setJoining] = useState<RequestView | null>(null);
  const [inviteOpen, setInviteOpen] = useState(!!welcome);

  const { open, pending, categories, stats } = useMemo(
    () => ({
      open: requests
        .filter((r) => r.status === "open" && new Date(r.deadline).getTime() > now)
        .sort((a, b) => a.deadline.localeCompare(b.deadline))
        .slice(0, 6),
      pending: requests.filter((r) => r.status === "fully_matched" || r.status === "purchasing"),
      categories: popularCategories(requests),
      stats: activityStats(requests, user.id),
    }),
    [requests, now, user.id],
  );

  if (!detail) return null;
  const { space, role, members } = detail;
  const archived = !!space.archived_at;

  return (
    <div className="space-y-10">
      {/* Space header */}
      <section className="overflow-hidden rounded-3xl border bg-card shadow-sm">
        {space.cover_url ? (
          <img src={space.cover_url} alt="" className="h-36 w-full object-cover sm:h-44" />
        ) : (
          <div className="h-20 w-full bg-gradient-to-br from-emerald-50 to-teal-100 dark:from-emerald-950/40 dark:to-teal-900/30 sm:h-24" />
        )}
        <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:px-6 sm:pb-6">
          <SpaceAvatar space={{ ...space, cover_url: null }} className="-mt-8 size-16 text-3xl ring-4 ring-card" />
          <div className="min-w-0 flex-1 sm:pb-0.5">
            <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
              {t(`spaceTypes.${space.type}`)} · {t(`roles.${role}`)}
            </p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
              <bdi>{space.name}</bdi>
            </h1>
            {space.description && (
              <p className="mt-1 text-sm text-muted-foreground" dir="auto">
                {space.description}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Users className="size-3.5" aria-hidden /> {t("common.members", { count: members.length })}
              </span>
              {space.location && (
                <span className="flex items-center gap-1.5">
                  <MapPin className="size-3.5" aria-hidden /> <bdi>{space.location}</bdi>
                </span>
              )}
              <span className="font-medium text-primary">{t("spaceDashboard.savedHere", { amount: formatMoneyByCurrency(stats.saved, space.currency) })}</span>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {!archived && (
              <Button asChild>
                <Link to="/spaces/$spaceId/requests/new" params={{ spaceId }} data-testid="space-create-request">
                  <Plus /> {t("nav.create")}
                </Link>
              </Button>
            )}
            {!archived && (
              <Button variant="outline" onClick={() => setInviteOpen(true)} data-testid="invite-button">
                <UserPlus /> {t("invites.invite")}
              </Button>
            )}
          </div>
        </div>
        {!archived && (
          <div className="flex flex-wrap items-center gap-2 border-t bg-muted/30 px-5 py-2.5 sm:px-6">
            <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-primary" aria-hidden /> {t("create.quickStart")}
            </span>
            {QUICK.map((q) => (
              <Link
                key={q.key}
                to="/spaces/$spaceId/requests/new"
                params={{ spaceId }}
                search={{ template: q.key }}
                className="rounded-full border bg-card px-3 py-1 text-xs font-medium transition hover:border-primary/50 hover:bg-accent active:scale-[0.97]"
              >
                <span aria-hidden>{q.emoji}</span> {t(`dashboard.quick.${q.key}`)}
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-10">
          <section aria-labelledby="open-title">
            <SectionTitle
              id="open-title"
              icon={<Sparkles className="size-5 text-primary" />}
              title={t("dashboard.openForSharing")}
              subtitle={t("dashboard.openForSharingSub")}
              link={{ to: `/spaces/${spaceId}/requests`, label: t("dashboard.exploreAll") }}
            />
            {open.length ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {open.map((r) => (
                  <RequestCard key={r.id} request={r} onJoin={setJoining} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<ShoppingBasket />}
                title={t("dashboard.emptyTitle")}
                description={t("dashboard.emptyBody")}
                action={
                  !archived && (
                    <Button asChild>
                      <Link to="/spaces/$spaceId/requests/new" params={{ spaceId }}>
                        <Plus /> {t("nav.create")}
                      </Link>
                    </Button>
                  )
                }
              />
            )}
          </section>

          {pending.length > 0 && (
            <section aria-labelledby="pending-title">
              <SectionTitle
                id="pending-title"
                icon={<PackageCheck className="size-5 text-violet-500" />}
                title={t("spaceDashboard.pending")}
              />
              <Card className="divide-y">
                {pending.map((r) => (
                  <Link
                    key={r.id}
                    to="/spaces/$spaceId/requests/$requestId"
                    params={{ spaceId, requestId: r.id }}
                    className="flex items-center gap-3 p-3.5 transition hover:bg-muted/50"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium" dir="auto">
                      {r.item_name}
                    </span>
                    {myParticipation(r, user.id) && <span className="text-xs text-primary">{t("spaceDashboard.youreIn")}</span>}
                    <AvatarStack people={r.participants.map((p) => p.profile)} max={3} size="size-6" />
                    <StatusBadge status={r.status} />
                  </Link>
                ))}
              </Card>
            </section>
          )}
        </div>

        <aside className="space-y-8">
          {categories.length > 0 && (
            <section aria-labelledby="cats-title">
              <SectionTitle id="cats-title" title={t("spaceDashboard.popular")} />
              <div className="flex flex-wrap gap-2">
                {categories.map(([cat, count]) => {
                  const Icon = CATEGORIES[cat].icon;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        void navigate({ to: "/spaces/$spaceId/requests", params: { spaceId }, search: { category: cat, status: "all" } })
                      }
                      className="flex cursor-pointer items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm transition hover:border-primary/50"
                    >
                      <Icon className={`size-4 ${CATEGORIES[cat].text}`} aria-hidden /> {t(`category.${cat}`)}
                      <span className="text-xs text-muted-foreground">{formatNumber(count)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section aria-labelledby="members-title">
            <SectionTitle
              id="members-title"
              title={t("nav.members")}
              link={{ to: `/spaces/${spaceId}/members`, label: t("dashboard.seeAll") }}
            />
            <Card className="p-4">
              <ul className="flex flex-wrap gap-2">
                {members.slice(0, 12).map((m) => (
                  <li key={m.user_id}>
                    <MemberAvatar profile={m.profile} className="size-9 text-xs" />
                  </li>
                ))}
              </ul>
              {can(role, "invites.manage") && !archived && (
                <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => setInviteOpen(true)}>
                  <UserPlus /> {t("invites.invite")}
                </Button>
              )}
            </Card>
          </section>

          <section aria-labelledby="feed-title">
            <SectionTitle id="feed-title" icon={<Activity className="size-5 text-primary" />} title={t("spaceDashboard.activity")} />
            <Card className="divide-y" data-testid="activity-feed">
              {feed.slice(0, 8).map((a) => (
                <div key={a.id} className="flex items-start gap-2.5 p-3 text-sm">
                  {a.actor ? <MemberAvatar profile={a.actor} className="size-7 text-[10px]" /> : <span className="size-7" />}
                  <p className="min-w-0 flex-1">
                    {t(`spaceDashboard.feed.${a.kind}`, { name: a.actor?.full_name.split(" ")[0] ?? "", item: a.item_name ?? "" })}
                    <span className="block text-xs text-muted-foreground">{timeAgo(a.created_at)}</span>
                  </p>
                </div>
              ))}
              {feed.length === 0 && <p className="p-3 text-sm text-muted-foreground">{t("spaceDashboard.quiet")}</p>}
            </Card>
          </section>
        </aside>
      </div>

      <JoinDialog
        request={joining && (requests.find((r) => r.id === joining.id) ?? joining)}
        open={!!joining}
        onOpenChange={(o) => !o && setJoining(null)}
      />
      <InviteDialog spaceId={spaceId} open={inviteOpen} onOpenChange={setInviteOpen} welcome={!!welcome} />
    </div>
  );
}
