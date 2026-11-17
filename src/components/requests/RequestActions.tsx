import { Ban, Check, CheckCircle2, Loader2, LogOut, Pencil, Receipt, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, Input, Label, Skeleton } from "@/components/ui/primitives";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/radix";
import { useCancelRequest, useCompletePurchase, useLeaveRequest, useStartPurchase } from "@/hooks/queries";
import { currencySymbol, formatMoney, formatUnits, parseAmountToCents, timeAgo } from "@/i18n/format";
import { STATUSES } from "@/lib/categories";
import { isActive, splitCosts } from "@/lib/share-math";
import { cn } from "@/lib/utils";
import type { RequestStatus, RequestView } from "@/types";

type ConfirmKind = "cancel" | "leave" | "buy";

export function ActionButtons({
  r,
  isMember,
  isCreator,
  canModerate = false,
  isBuyer,
  overdue,
  onJoin,
  onConfirm,
  onComplete,
}: {
  r: RequestView;
  isMember: boolean;
  isCreator: boolean;
  /** Owners/admins may cancel any request in their Space (moderation). */
  canModerate?: boolean;
  isBuyer: boolean;
  overdue: boolean;
  onJoin: () => void;
  onConfirm: (k: ConfirmKind) => void;
  onComplete: () => void;
}) {
  const { t } = useTranslation();
  const canCancel = (isCreator || canModerate) && isActive(r);
  const buttons: React.ReactNode[] = [];

  if (r.status === "open" && !overdue) {
    if (!isMember)
      buttons.push(
        <Button key="join" size="lg" className="w-full" onClick={onJoin}>
          {t("actions.joinSharing")}
        </Button>,
      );
    else
      buttons.push(
        <Button key="edit" variant="outline" className="w-full" onClick={onJoin}>
          <Pencil /> {t("actions.changeShare")}
        </Button>,
      );
  }
  if (r.status === "fully_matched" && isMember)
    buttons.push(
      <Button key="buy" size="lg" className="w-full" onClick={() => onConfirm("buy")}>
        <ShoppingBag /> {t("actions.buyIt")}
      </Button>,
    );
  if (r.status === "purchasing" && (isBuyer || isCreator))
    buttons.push(
      <Button key="done" size="lg" className="w-full" onClick={onComplete}>
        <Receipt /> {t("actions.confirmPurchase")}
      </Button>,
    );
  if (isMember && !isCreator && (r.status === "open" || r.status === "fully_matched"))
    buttons.push(
      <Button key="leave" variant="ghost" className="w-full text-muted-foreground" onClick={() => onConfirm("leave")}>
        <LogOut className="rtl:-scale-x-100" /> {t("actions.leave")}
      </Button>,
    );
  if (canCancel)
    buttons.push(
      <Button
        key="cancel"
        variant="ghost"
        className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => onConfirm("cancel")}
      >
        <Ban /> {t("actions.cancel")}
      </Button>,
    );

  const hintKey =
    r.status === "fully_matched" && !isMember
      ? "hintMatchedOutsider"
      : r.status === "purchasing" && !isBuyer && isMember
        ? "hintPurchasingMember"
        : r.status === "purchasing" && !isMember
          ? "hintPurchasingOutsider"
          : r.status === "open" && overdue
            ? "hintOverdue"
            : r.status === "completed"
              ? "hintCompleted"
              : r.status === "cancelled"
                ? "hintCancelled"
                : r.status === "expired"
                  ? "hintExpired"
                  : null;

  return (
    <>
      {buttons}
      {hintKey && (
        <p className={cn("text-center text-sm text-muted-foreground", buttons.length && "pt-1")} data-testid="status-hint">
          {t(`actions.${hintKey}`)}
        </p>
      )}
    </>
  );
}

export function ConfirmDialog({ r, kind, onClose }: { r: RequestView; kind: ConfirmKind | null; onClose: () => void }) {
  const { t } = useTranslation();
  const cancel = useCancelRequest();
  const leave = useLeaveRequest();
  const buy = useStartPurchase();
  const copy = {
    cancel: {
      title: t("actions.confirmCancelTitle"),
      body: t("actions.confirmCancelBody", { item: r.item_name }),
      cta: t("actions.cancel"),
      m: cancel,
      destructive: true,
    },
    leave: {
      title: t("actions.confirmLeaveTitle"),
      body: t("actions.confirmLeaveBody"),
      cta: t("actions.confirmLeave"),
      m: leave,
      destructive: true,
    },
    buy: {
      title: t("actions.confirmBuyTitle"),
      body: t("actions.confirmBuyBody", { item: r.item_name, price: formatMoney(r.total_price_cents, r.currency) }),
      cta: t("actions.confirmBuy"),
      m: buy,
      destructive: false,
    },
  };
  const c = kind ? copy[kind] : null;
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {c && (
          <>
            <DialogHeader>
              <DialogTitle>{c.title}</DialogTitle>
              <DialogDescription>{c.body}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                {t("common.neverMind")}
              </Button>
              <Button
                variant={c.destructive ? "destructive" : "default"}
                disabled={c.m.isPending}
                onClick={() => c.m.mutate({ id: r.id }, { onSuccess: onClose })}
                data-testid="confirm-action"
              >
                {c.m.isPending && <Loader2 className="animate-spin" />}
                {c.cta}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function CompleteDialog({ r, open, onOpenChange }: { r: RequestView; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  const complete = useCompletePurchase();
  const [amount, setAmount] = useState((r.total_price_cents / 100).toFixed(2));
  const [note, setNote] = useState("");
  const cents = parseAmountToCents(amount) ?? 0;
  const preview = splitCosts(cents, r.total_units, r.participants);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("actions.completeTitle")}</DialogTitle>
          <DialogDescription>{t("actions.completeBody")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="paid">{t("actions.amountPaid")}</Label>
            <div className="relative" dir="ltr">
              <span className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                {currencySymbol(r.currency)}
              </span>
              <Input
                id="paid"
                inputMode="decimal"
                className="ps-7 text-lg font-semibold"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.,٫۰-۹]/g, ""))}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pnote">{t("actions.note")}</Label>
            <Input
              id="pnote"
              dir="auto"
              placeholder={t("actions.notePlaceholder")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
            />
          </div>
          <div className="rounded-2xl bg-muted/60 p-3">
            {preview.map((p) => (
              <div key={p.user_id} className="flex justify-between gap-3 py-1 text-sm">
                <span>
                  <bdi>{p.profile.full_name}</bdi>{" "}
                  <span className="text-muted-foreground">· {formatUnits(p.units, r.share_mode, r.unit_label)}</span>
                </span>
                <span className="font-semibold tabular-nums">{formatMoney(p.cost_cents, r.currency)}</span>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.back")}
          </Button>
          <Button
            disabled={cents <= 0 || complete.isPending}
            onClick={() => complete.mutate({ id: r.id, cents, note: note || null }, { onSuccess: () => onOpenChange(false) })}
            data-testid="complete-submit"
          >
            {complete.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {t("actions.markCompleted")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const FLOW: RequestStatus[] = ["open", "fully_matched", "purchasing", "completed"];

export function Lifecycle({ r, buyerName, buyerIsMe }: { r: RequestView; buyerName: string | null; buyerIsMe: boolean }) {
  const { t } = useTranslation();
  const terminal = r.status === "cancelled" || r.status === "expired";
  const idx = FLOW.indexOf(r.status);
  const sub: Partial<Record<RequestStatus, string>> = {
    open: t("actions.posted", { time: timeAgo(r.created_at) }),
    fully_matched: t("actions.allocated"),
    purchasing: buyerName
      ? r.status === "completed"
        ? buyerIsMe
          ? t("actions.youBought")
          : t("actions.nameBought", { name: buyerName })
        : buyerIsMe
          ? t("actions.youBuying")
          : t("actions.nameBuying", { name: buyerName })
      : t("actions.volunteer"),
    completed: r.purchase
      ? t("actions.boughtFor", { price: formatMoney(r.purchase.actual_total_cents, r.currency), time: timeAgo(r.purchase.purchased_at) })
      : t("statusHint.completed"),
  };
  return (
    <Card className="p-5">
      <h3 className="mb-4 text-sm font-semibold">{t("actions.progress")}</h3>
      <ol className="relative space-y-4">
        {FLOW.map((s, i) => {
          const done = !terminal && (i < idx || r.status === "completed");
          const current = !terminal && i === idx && r.status !== "completed";
          return (
            <li key={s} className="relative flex gap-3" aria-current={current ? "step" : undefined}>
              {i < FLOW.length - 1 && (
                <span className={cn("absolute start-[11px] top-6 h-[calc(100%-4px)] w-0.5", done ? "bg-primary" : "bg-border")} />
              )}
              <span
                className={cn(
                  "relative z-10 grid size-6 shrink-0 place-items-center rounded-full border-2 text-[10px] transition",
                  done && "border-primary bg-primary text-primary-foreground",
                  current && "border-primary bg-card text-primary ring-4 ring-primary/15",
                  !done && !current && "border-border bg-card text-muted-foreground",
                )}
              >
                {done ? <Check className="size-3.5" /> : (i + 1).toLocaleString(document.documentElement.lang || undefined)}
              </span>
              <div className={cn("pt-0.5", !done && !current && "opacity-50")}>
                <div className="text-sm font-medium">{t(`status.${s}`)}</div>
                <div className="text-xs text-muted-foreground">{current || done ? sub[s] : t(`statusHint.${s}`)}</div>
              </div>
            </li>
          );
        })}
      </ol>
      {terminal && (
        <div className={cn("mt-4 rounded-xl px-3 py-2 text-sm ring-1 ring-inset", STATUSES[r.status].className)}>
          <b>{t(`status.${r.status}`)}</b> — {t(`statusHint.${r.status}`)}
        </div>
      )}
    </Card>
  );
}

export function Fact({
  icon,
  label,
  value,
  sub,
  urgent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  urgent?: boolean;
}) {
  return (
    <div className="flex gap-3 bg-card p-4 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
      {icon}
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-semibold" dir="auto">
          {value}
        </div>
        {sub && (
          <div className={cn("text-xs", urgent ? "font-medium text-orange-600 dark:text-orange-400" : "text-muted-foreground")}>{sub}</div>
        )}
      </div>
    </div>
  );
}

export function DetailsSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]" aria-hidden>
      <div className="space-y-6">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
      <Skeleton className="h-56 rounded-2xl" />
    </div>
  );
}
