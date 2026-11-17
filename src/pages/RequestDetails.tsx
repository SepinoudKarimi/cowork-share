import { Link, useNavigate, useParams, useRouter } from "@tanstack/react-router";
import { ArrowLeft, CalendarClock, Check, CircleDollarSign, Crown, MapPin, Repeat, SearchX, Star, StickyNote, UserX } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CategoryBadge, CategoryTile, EmptyState, MemberAvatar, ShareBar, StatusBadge } from "@/components/requests/bits";
import { JoinDialog } from "@/components/requests/JoinDialog";
import { ActionButtons, CompleteDialog, ConfirmDialog, DetailsSkeleton, Fact, Lifecycle } from "@/components/requests/RequestActions";
import { RequestChat } from "@/components/requests/RequestChat";
import { SpaceChip } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { useRequest, useSaveFavorite, useSession, useSetPaid, useSpace } from "@/hooks/queries";
import { useNow } from "@/hooks/useNow";
import { currentLanguage } from "@/i18n";
import { formatMoney as fmtMoney, formatDeadline, formatPercent, formatUnits, timeAgo, timeLeft } from "@/i18n/format";
import { can } from "@/lib/permissions";
import { effectivePrice, myParticipation, pct, shareCost } from "@/lib/share-math";
import { costBreakdown } from "@/lib/stats";
import { cn, firstName, isUrgent } from "@/lib/utils";
import type { RequestView } from "@/types";

export function RequestDetailsPage() {
  const { t } = useTranslation();
  const { spaceId, requestId } = useParams({ from: "/_app/spaces/$spaceId/requests/$requestId" });
  const { data: r, isPending, error } = useRequest(requestId);

  if (isPending) return <DetailsSkeleton />;
  if (error || !r)
    return (
      <EmptyState
        icon={<SearchX />}
        title={t("details.notFoundTitle")}
        description={t("details.notFoundBody")}
        action={
          <Button asChild>
            <Link to="/spaces/$spaceId/requests" params={{ spaceId }}>
              {t("details.browse")}
            </Link>
          </Button>
        }
      />
    );
  return <Details r={r} />;
}

function Details({ r }: { r: RequestView }) {
  const { t } = useTranslation();
  const { user } = useSession();
  const navigate = useNavigate();
  const router = useRouter();
  const { data: space } = useSpace(r.space_id);
  const saveFavorite = useSaveFavorite();
  const formatMoney = (cents: number) => fmtMoney(cents, r.currency);
  const canModerate = !!space && can(space.role, "request.moderate");
  const now = useNow(15_000);
  const [joinOpen, setJoinOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | "cancel" | "leave" | "buy">(null);
  const [completeOpen, setCompleteOpen] = useState(false);
  const setPaidMut = useSetPaid();

  const mine = myParticipation(r, user.id);
  const isCreator = r.creator_id === user.id;
  const isBuyer = r.purchaser_id === user.id;
  const breakdown = costBreakdown(r);
  const price = effectivePrice(r);
  const myCost = breakdown.find((p) => p.user_id === user.id)?.cost_cents ?? 0;
  const remainingCost = shareCost(r.total_price_cents, r.remaining_units, r.total_units);
  const unit = (n: number) => formatUnits(n, r.share_mode, r.unit_label);
  const overdue = new Date(r.deadline).getTime() <= now;
  const buyer = r.participants.find((p) => p.user_id === r.purchaser_id)?.profile;
  const singleUnit =
    r.share_mode === "percent" ? formatPercent(1) : currentLanguage() === "en" ? r.unit_label.replace(/s$/, "") : r.unit_label;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t("nav.breadcrumb")} className="flex items-center gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            onClick={() =>
              window.history.length > 1
                ? router.history.back()
                : void navigate({ to: "/spaces/$spaceId/requests", params: { spaceId: r.space_id } })
            }
            className="flex cursor-pointer items-center gap-1.5 hover:text-foreground"
          >
            <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden /> {t("nav.back")}
          </button>
          <span aria-hidden>·</span>
          <Link to="/spaces/$spaceId/dashboard" params={{ spaceId: r.space_id }} className="hover:text-foreground">
            <SpaceChip space={r.space} />
          </Link>
        </nav>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              saveFavorite.mutate({
                item_name: r.item_name,
                category: r.category,
                share_mode: r.share_mode,
                total_units: r.total_units,
                unit_label: r.unit_label,
                total_price_cents: r.total_price_cents,
                store: r.store,
              })
            }
          >
            <Star aria-hidden /> {t("details.saveFavorite")}
          </Button>
          {!space?.space.archived_at && (
            <Button asChild variant="ghost" size="sm">
              <Link to="/spaces/$spaceId/requests/new" params={{ spaceId: r.space_id }} search={{ repeat: r.id }}>
                <Repeat aria-hidden /> {t("details.repeat")}
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          {/* Header */}
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-5 p-5 sm:flex-row sm:p-6">
              <CategoryTile
                category={r.category}
                image={r.image_url}
                className="aspect-[16/9] w-full shrink-0 sm:aspect-square sm:size-36"
                iconClass="size-14"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={r.status} />
                  <CategoryBadge category={r.category} />
                </div>
                <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl" dir="auto">
                  {r.item_name}
                </h1>
                {r.description && (
                  <p className="mt-1.5 text-muted-foreground" dir="auto">
                    {r.description}
                  </p>
                )}
                <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                  <MemberAvatar profile={r.creator} className="size-6 text-[10px]" />
                  <span>
                    {t("details.postedBy", { name: isCreator ? t("common.you") : r.creator.full_name, time: timeAgo(r.created_at) })}
                  </span>
                </div>
              </div>
            </div>
            <div className="grid gap-px border-t bg-border sm:grid-cols-3">
              <Fact
                icon={<CircleDollarSign />}
                label={r.purchase ? t("details.actualPrice") : t("details.estimatedPrice")}
                value={formatMoney(price)}
                sub={
                  r.purchase && r.purchase.actual_total_cents !== r.total_price_cents
                    ? t("details.estimateWas", { price: formatMoney(r.total_price_cents) })
                    : undefined
                }
              />
              <Fact
                icon={<CalendarClock />}
                label={t("details.deadline")}
                value={formatDeadline(r.deadline)}
                sub={r.status === "open" || r.status === "fully_matched" ? timeLeft(r.deadline, now) : undefined}
                urgent={r.status === "open" && isUrgent(r.deadline, now)}
              />
              <Fact icon={<MapPin />} label={t("details.where")} value={r.store ?? t("details.notSpecified")} />
            </div>
            {r.notes && (
              <div className="flex gap-2 border-t bg-amber-50/60 px-5 py-3 text-sm dark:bg-amber-950/20">
                <StickyNote className="mt-0.5 size-4 shrink-0 text-amber-600" /> <span dir="auto">{r.notes}</span>
              </div>
            )}
          </Card>

          {/* Shares */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="font-semibold">{t("details.whoSharing")}</h2>
                <p className="text-sm text-muted-foreground" data-testid="claimed-summary">
                  {t("details.claimedSummary", {
                    members: t("common.members", { count: r.participants.length }),
                    pct: formatPercent(pct(r.claimed_units, r.total_units)),
                  })}
                </p>
              </div>
              {r.remaining_units > 0 && r.status === "open" && (
                <div className="text-end text-sm">
                  <div className="font-semibold text-primary" data-testid="remaining-units">
                    {t("details.available", { units: unit(r.remaining_units) })}
                  </div>
                  <div className="text-muted-foreground">{t("details.approx", { cost: formatMoney(remainingCost) })}</div>
                </div>
              )}
            </div>
            <ShareBar participants={r.participants} totalUnits={r.total_units} className="mt-4 h-3.5" />

            <div className="mt-5 divide-y" data-testid="cost-breakdown">
              {breakdown.map((p) => {
                const isMe = p.user_id === user.id;
                const canTogglePaid =
                  (r.status === "purchasing" || r.status === "completed") && p.user_id !== r.purchaser_id && (isMe || isBuyer);
                return (
                  <div key={p.user_id} className="flex items-center gap-3 py-3" data-testid={`participant-${p.user_id}`}>
                    <MemberAvatar profile={p.profile} className="size-9 text-xs" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate text-sm font-medium">
                        <bdi>{isMe ? t("common.you") : p.profile.full_name}</bdi>
                        {!p.is_member && (
                          <span className="flex items-center gap-0.5 text-[10px] font-normal text-muted-foreground">
                            <UserX className="size-3" aria-hidden /> {t("common.formerMember")}
                          </span>
                        )}
                        {p.is_creator && <Crown className="size-3.5 text-amber-500" aria-label={t("details.creator")} />}
                        {p.user_id === r.purchaser_id && (
                          <span className="rounded-full bg-sky-100 px-1.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                            {t("details.buyer")}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {r.share_mode === "percent" ? unit(p.units) : `${unit(p.units)} · ${formatPercent(pct(p.units, r.total_units))}`}
                      </div>
                    </div>
                    {(r.status === "purchasing" || r.status === "completed") && p.user_id !== r.purchaser_id && (
                      <button
                        type="button"
                        disabled={!canTogglePaid}
                        onClick={() => setPaidMut.mutate({ id: r.id, userId: p.user_id, paid: !p.has_paid })}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-xs font-medium transition",
                          p.has_paid
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-muted text-muted-foreground",
                          canTogglePaid && "cursor-pointer hover:ring-2 hover:ring-primary/30",
                        )}
                        title={canTogglePaid ? t("details.togglePaid") : undefined}
                        aria-pressed={p.has_paid}
                      >
                        {p.has_paid ? (
                          <span className="flex items-center gap-1">
                            <Check className="size-3" /> {t("details.paid")}
                          </span>
                        ) : (
                          t("details.unpaid")
                        )}
                      </button>
                    )}
                    <div className="w-20 text-end font-semibold tabular-nums" data-testid="participant-cost">
                      {formatMoney(p.cost_cents)}
                    </div>
                  </div>
                );
              })}
              {r.remaining_units > 0 && r.status === "open" && (
                <div className="flex items-center gap-3 py-3 text-muted-foreground">
                  <div className="grid size-9 place-items-center rounded-full border-2 border-dashed text-xs">?</div>
                  <div className="flex-1 text-sm">{t("details.openShare", { units: unit(r.remaining_units) })}</div>
                  <div className="w-20 text-end tabular-nums">{formatMoney(remainingCost)}</div>
                </div>
              )}
              <div className="flex items-center justify-between pt-3 text-sm">
                <span className="text-muted-foreground">{r.purchase ? t("details.totalReceipt") : t("details.totalEstimated")}</span>
                <span className="font-bold tabular-nums">{formatMoney(price)}</span>
              </div>
            </div>
          </Card>

          <RequestChat request={r} isMember={!!mine} />
        </div>

        {/* Action column */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            {space?.space.archived_at && <p className="mb-3 text-sm text-muted-foreground">{t("spaces.archivedBody")}</p>}
            {mine ? (
              <div className="mb-4 rounded-2xl bg-primary/8 p-4 ring-1 ring-primary/20" data-testid="my-share">
                <div className="text-xs font-medium text-primary">{t("details.yourShare")}</div>
                <div className="mt-1 flex items-baseline justify-between gap-3">
                  <span className="text-2xl font-bold">{unit(mine.units)}</span>
                  <span className="text-2xl font-bold text-primary tabular-nums">{formatMoney(myCost)}</span>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {t("details.youSave", { amount: formatMoney(price - myCost) })}
                  {r.status === "completed" && !isBuyer && buyer && <> · {t("details.payBuyer", { name: firstName(buyer.full_name) })}</>}
                </div>
              </div>
            ) : (
              r.status === "open" && (
                <div className="mb-4">
                  <div className="text-sm text-muted-foreground">{t("details.joinFrom")}</div>
                  <div className="text-3xl font-bold tracking-tight">{formatMoney(shareCost(r.total_price_cents, 1, r.total_units))}</div>
                  <div className="text-xs text-muted-foreground">
                    {t("details.perUnit", { unit: singleUnit, units: unit(r.remaining_units) })}
                  </div>
                </div>
              )
            )}

            <div className="space-y-2">
              <ActionButtons
                r={r}
                isMember={!!mine}
                isCreator={isCreator}
                canModerate={canModerate && !space?.space.archived_at}
                isBuyer={isBuyer}
                overdue={overdue}
                onJoin={() => setJoinOpen(true)}
                onConfirm={setConfirm}
                onComplete={() => setCompleteOpen(true)}
              />
            </div>
          </Card>

          <Lifecycle r={r} buyerName={buyer ? firstName(buyer.full_name) : null} buyerIsMe={r.purchaser_id === user.id} />
        </aside>
      </div>

      <JoinDialog request={r} open={joinOpen} onOpenChange={setJoinOpen} />
      <ConfirmDialog r={r} kind={confirm} onClose={() => setConfirm(null)} />
      <CompleteDialog r={r} open={completeOpen} onOpenChange={setCompleteOpen} />
    </div>
  );
}
