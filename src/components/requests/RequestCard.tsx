import { Link } from "react-router-dom";
import { Clock, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { AvatarStack, CategoryBadge, CategoryTile, ShareBar, StatusBadge } from "@/components/requests/bits";
import { useNow } from "@/hooks/useNow";
import { useSession } from "@/context/session";
import { formatPercent, formatUnits } from "@/i18n/format";
import { myParticipation, pct, shareCost } from "@/lib/share-math";
import { cn, firstName, formatMoney, isUrgent, timeLeft } from "@/lib/utils";
import type { RequestView } from "@/types";

export function RequestCard({ request: r, onJoin }: { request: RequestView; onJoin?: (r: RequestView) => void }) {
  const { t } = useTranslation();
  const { user } = useSession();
  const now = useNow();
  const mine = myParticipation(r, user.id);
  const remainingCost = shareCost(r.total_price_cents, r.remaining_units, r.total_units);
  const urgent = r.status === "open" && isUrgent(r.deadline, now);
  const canJoin = r.status === "open" && !mine && r.remaining_units > 0;
  const unit = (n: number) => formatUnits(n, r.share_mode, r.unit_label);

  return (
    <Card
      data-testid={`request-card-${r.id}`}
      className="group relative flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5"
    >
      <Link to={`/requests/${r.id}`} className="absolute inset-0 z-0" aria-label={t("card.open", { item: r.item_name })} />
      <div className="flex gap-4 p-4 pb-3">
        <CategoryTile category={r.category} image={r.image_url} className="size-16 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate font-semibold leading-tight" dir="auto">
              {r.item_name}
            </h3>
            <StatusBadge status={r.status} className="shrink-0" />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <CategoryBadge category={r.category} />
            <span className="text-xs text-muted-foreground">
              {r.creator_id === user.id ? t("card.byYou") : t("card.byName", { name: firstName(r.creator.full_name) })}
            </span>
          </div>
          <p className="mt-1.5 text-lg font-bold tracking-tight">
            {formatMoney(r.total_price_cents)}
            <span className="ms-1 text-xs font-normal text-muted-foreground">{t("common.total")}</span>
          </p>
        </div>
      </div>

      <div className="px-4">
        <ShareBar participants={r.participants} totalUnits={r.total_units} />
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span className="font-medium">{t("card.claimed", { pct: formatPercent(pct(r.claimed_units, r.total_units)) })}</span>
          {r.remaining_units > 0 && r.status === "open" ? (
            <span className="text-muted-foreground" data-testid="card-remaining">
              {t("card.left", { units: unit(r.remaining_units), cost: formatMoney(remainingCost) })}
            </span>
          ) : (
            <span className="text-muted-foreground">{t("card.sharing", { count: r.participants.length })}</span>
          )}
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 p-4 pt-3">
        <div className="flex min-w-0 items-center gap-3">
          <AvatarStack people={r.participants.map((p) => p.profile)} />
          <div className="min-w-0 text-xs text-muted-foreground">
            <div className={cn("flex items-center gap-1", urgent && "font-medium text-orange-600 dark:text-orange-400")}>
              <Clock className="size-3" /> {r.status === "open" || r.status === "fully_matched" ? timeLeft(r.deadline, now) : "—"}
            </div>
            {r.store && (
              <div className="flex items-center gap-1 truncate">
                <MapPin className="size-3 shrink-0" />{" "}
                <span className="truncate" dir="auto">
                  {r.store}
                </span>
              </div>
            )}
          </div>
        </div>
        {canJoin && onJoin ? (
          <Button size="sm" className="relative z-10" onClick={() => onJoin(r)}>
            {t("common.join")}
          </Button>
        ) : mine ? (
          <span className="relative z-10 shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-medium whitespace-nowrap text-accent-foreground">
            {t("card.you", { units: unit(mine.units) })}
          </span>
        ) : null}
      </div>
    </Card>
  );
}

export function RequestCardSkeleton() {
  return (
    <Card className="p-4" aria-hidden>
      <div className="flex gap-4">
        <div className="size-16 animate-pulse rounded-2xl bg-muted" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
          <div className="h-5 w-1/4 animate-pulse rounded bg-muted" />
        </div>
      </div>
      <div className="mt-4 h-2.5 animate-pulse rounded-full bg-muted" />
      <div className="mt-4 flex justify-between">
        <div className="h-7 w-20 animate-pulse rounded-full bg-muted" />
        <div className="h-8 w-16 animate-pulse rounded-full bg-muted" />
      </div>
    </Card>
  );
}
