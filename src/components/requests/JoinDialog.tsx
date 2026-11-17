import { useNavigate } from "@tanstack/react-router";
import { CheckCircle2, Loader2, Minus, PiggyBank, Plus, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CategoryTile } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Slider } from "@/components/ui/radix";
import { useJoinRequest, useSession } from "@/hooks/queries";
import { formatMoney, formatUnits } from "@/i18n/format";
import { claimPresets, defaultClaim, maxClaimable, myParticipation, pct, savingsFor, shareCost } from "@/lib/share-math";
import { cn, firstName } from "@/lib/utils";
import type { RequestView } from "@/types";

export function JoinDialog({
  request: r,
  open,
  onOpenChange,
}: {
  request: RequestView | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{r && <JoinForm key={r.id + String(open)} request={r} onDone={() => onOpenChange(false)} />}</DialogContent>
    </Dialog>
  );
}

/** Step size for the slider and +/- buttons: 10 g / 10 ml for larger weights and volumes, otherwise 1. */
const stepFor = (r: RequestView) => ((r.share_mode === "weight" || r.share_mode === "volume") && r.total_units >= 200 ? 10 : 1);

function JoinForm({ request: r, onDone }: { request: RequestView; onDone: () => void }) {
  const { t } = useTranslation();
  const { user } = useSession();
  const navigate = useNavigate();
  const join = useJoinRequest();
  const mine = myParticipation(r, user.id);
  const [done, setDone] = useState(false);
  // Freeze the "mode" when the dialog opens: after a successful join the cache already shows us as a member.
  const [isEdit] = useState(() => !!mine);
  // The most this member can hold: what's free plus what they already have.
  const max = maxClaimable(r, mine);
  const step = stepFor(r);
  const [units, setUnits] = useState(() => mine?.units ?? defaultClaim(r.share_mode, max));

  useEffect(() => {
    if (!done) setUnits((u) => Math.max(1, Math.min(u, max)));
  }, [max, done]);

  const presets = useMemo(() => claimPresets(r.share_mode, r.total_units, max), [max, r.share_mode, r.total_units]);
  const money = (cents: number) => formatMoney(cents, r.currency);
  const cost = shareCost(r.total_price_cents, units, r.total_units);
  const saved = savingsFor(r, units);
  const remainingAfter = r.remaining_units + (mine?.units ?? 0) - units;
  const participantsAfter = r.participants.length + (isEdit ? 0 : 1);
  const unit = (n: number) => formatUnits(n, r.share_mode, r.unit_label);

  if (done) {
    return (
      <div
        className="flex flex-col items-center py-4 text-center animate-in fade-in-0 zoom-in-95 motion-reduce:animate-none"
        data-testid="join-success"
      >
        <div className="mb-4 grid size-16 place-items-center rounded-full bg-primary/15 text-primary">
          <CheckCircle2 className="size-9" aria-hidden />
        </div>
        <DialogTitle>{isEdit ? t("join.doneEditTitle") : t("join.doneTitle")}</DialogTitle>
        <DialogDescription className="mt-1.5">
          {t("join.doneBody", { units: unit(units), item: r.item_name, cost: money(cost) })}{" "}
          {remainingAfter === 0 ? t("join.doneMatched") : t("join.doneNotified", { name: firstName(r.creator.full_name) })}
        </DialogDescription>
        <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
          <Button variant="outline" onClick={onDone}>
            {t("common.close")}
          </Button>
          <Button
            onClick={() => {
              onDone();
              void navigate({ to: "/spaces/$spaceId/requests/$requestId", params: { spaceId: r.space_id, requestId: r.id } });
            }}
          >
            {t("join.openChat")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-3">
          <CategoryTile category={r.category} image={r.image_url} className="size-12" iconClass="size-6" />
          <div className="min-w-0">
            <DialogTitle>{isEdit ? t("join.editTitle") : t("join.title", { item: r.item_name })}</DialogTitle>
            <DialogDescription>
              {t("join.summary", { total: money(r.total_price_cents), units: unit(r.remaining_units) })}
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>

      <div className="space-y-4">
        <div className="rounded-2xl bg-muted/60 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm text-muted-foreground" id="join-amount-label">
              {t("join.howMuch")}
            </span>
            <output className="text-2xl font-bold tabular-nums" data-testid="join-units" aria-live="polite">
              {unit(units)}
            </output>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("join.less")}
              disabled={units <= 1}
              onClick={() => setUnits((u) => Math.max(1, u - step))}
            >
              <Minus />
            </Button>
            <Slider
              value={[units]}
              min={1}
              max={Math.max(1, max)}
              step={1}
              onValueChange={([v]) => setUnits(v!)}
              disabled={max <= 1}
              aria-labelledby="join-amount-label"
            />
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("join.more")}
              disabled={units >= max}
              onClick={() => setUnits((u) => Math.min(max, u + step))}
            >
              <Plus />
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {presets.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setUnits(v)}
                aria-pressed={v === units}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                  v === units ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/50",
                )}
              >
                {v === max ? t("join.allLeft", { units: unit(v) }) : unit(v)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label={t("join.youPay")} value={money(cost)} strong testId="join-cost" />
          <Stat label={t("join.youSave")} value={money(saved)} icon={<PiggyBank className="size-3.5" />} />
          <Stat label={t("join.sharing")} value={t("common.people", { count: participantsAfter })} icon={<Users className="size-3.5" />} />
        </div>

        <div>
          <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
            <span>{t("join.afterJoin")}</span>
            <span>{remainingAfter > 0 ? t("join.stillOpen", { units: unit(remainingAfter) }) : t("join.fullyMatched")}</span>
          </div>
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            {r.participants
              .filter((p) => p.user_id !== user.id)
              .map((p) => (
                <div
                  key={p.user_id}
                  className="h-full opacity-50"
                  style={{ width: `${pct(p.units, r.total_units)}%`, backgroundColor: p.profile.avatar_color }}
                />
              ))}
            <div className="h-full bg-primary transition-all" style={{ width: `${pct(units, r.total_units)}%` }} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("join.estimateHint")}</p>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button
          disabled={join.isPending || max < 1 || (isEdit && units === mine?.units)}
          onClick={() => join.mutate({ id: r.id, units }, { onSuccess: () => setDone(true) })}
          data-testid="join-submit"
        >
          {join.isPending && <Loader2 className="animate-spin" />}
          {isEdit ? t("join.update") : t("join.submit", { cost: money(cost) })}
        </Button>
      </DialogFooter>
    </>
  );
}

function Stat({
  label,
  value,
  strong,
  icon,
  testId,
}: {
  label: string;
  value: string;
  strong?: boolean;
  icon?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div className={cn("rounded-xl border p-2.5", strong && "border-primary/30 bg-primary/5")}>
      <div className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={cn("mt-0.5 font-semibold tabular-nums", strong && "text-lg text-primary")} data-testid={testId}>
        {value}
      </div>
    </div>
  );
}
