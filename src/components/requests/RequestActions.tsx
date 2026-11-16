import { useState } from "react";
import { Ban, Check, CheckCircle2, Loader2, LogOut, Pencil, Receipt, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input, Label, Skeleton } from "@/components/ui/primitives";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/radix";
import { useCancelRequest, useCompletePurchase, useLeaveRequest, useStartPurchase } from "@/hooks/queries";
import { STATUSES } from "@/lib/categories";
import { formatUnits, isActive, splitCosts } from "@/lib/share-math";
import { cn, formatMoney, timeAgo } from "@/lib/utils";
import type { RequestStatus, RequestView } from "@/types";

type ConfirmKind = "cancel" | "leave" | "buy";

export function ActionButtons({
  r,
  isMember,
  isCreator,
  isBuyer,
  overdue,
  onJoin,
  onConfirm,
  onComplete,
}: {
  r: RequestView;
  isMember: boolean;
  isCreator: boolean;
  isBuyer: boolean;
  overdue: boolean;
  onJoin: () => void;
  onConfirm: (k: ConfirmKind) => void;
  onComplete: () => void;
}) {
  const canCancel = isCreator && isActive(r);
  const buttons: React.ReactNode[] = [];

  if (r.status === "open" && !overdue) {
    if (!isMember)
      buttons.push(
        <Button key="join" size="lg" className="w-full" onClick={onJoin}>
          Join sharing
        </Button>,
      );
    else
      buttons.push(
        <Button key="edit" variant="outline" className="w-full" onClick={onJoin}>
          <Pencil /> Change my share
        </Button>,
      );
  }
  if (r.status === "fully_matched" && isMember)
    buttons.push(
      <Button key="buy" size="lg" className="w-full" onClick={() => onConfirm("buy")}>
        <ShoppingBag /> I'll buy it
      </Button>,
    );
  if (r.status === "purchasing" && (isBuyer || isCreator))
    buttons.push(
      <Button key="done" size="lg" className="w-full" onClick={onComplete}>
        <Receipt /> Confirm purchase
      </Button>,
    );
  if (isMember && !isCreator && (r.status === "open" || r.status === "fully_matched"))
    buttons.push(
      <Button key="leave" variant="ghost" className="w-full text-muted-foreground" onClick={() => onConfirm("leave")}>
        <LogOut /> Leave request
      </Button>,
    );
  if (canCancel)
    buttons.push(
      <Button key="cancel" variant="ghost" className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onConfirm("cancel")}>
        <Ban /> Cancel request
      </Button>,
    );

  const hint =
    r.status === "fully_matched" && !isMember
      ? "This item is fully matched. Keep an eye out — someone may leave."
      : r.status === "purchasing" && !isBuyer && isMember
        ? "The buyer will confirm the final price. Then settle your share with them."
        : r.status === "purchasing" && !isMember
          ? "This item is being purchased."
          : r.status === "open" && overdue
            ? "The deadline has passed — this request will close shortly."
            : r.status === "completed"
              ? "This item was bought and shared. 🎉"
              : r.status === "cancelled"
                ? "The creator cancelled this request."
                : r.status === "expired"
                  ? "The deadline passed before the item was fully matched."
                  : null;

  return (
    <>
      {buttons}
      {hint && <p className={cn("text-center text-sm text-muted-foreground", buttons.length && "pt-1")}>{hint}</p>}
    </>
  );
}

export function ConfirmDialog({ r, kind, onClose }: { r: RequestView; kind: ConfirmKind | null; onClose: () => void }) {
  const cancel = useCancelRequest();
  const leave = useLeaveRequest();
  const buy = useStartPurchase();
  const copy = {
    cancel: { title: "Cancel this request?", body: `Everyone sharing ${r.item_name} will be notified. This can't be undone.`, cta: "Cancel request", m: cancel, destructive: true },
    leave: { title: "Leave this request?", body: "Your share becomes available to others again.", cta: "Leave", m: leave, destructive: true },
    buy: { title: "Will you buy it?", body: `You'll pick up ${r.item_name}, pay ${formatMoney(r.total_price_cents)} (est.) and collect everyone's share afterwards.`, cta: "Yes, I'll buy it", m: buy, destructive: false },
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
                Never mind
              </Button>
              <Button variant={c.destructive ? "destructive" : "default"} disabled={c.m.isPending} onClick={() => c.m.mutate({ id: r.id }, { onSuccess: onClose })}>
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
  const complete = useCompletePurchase();
  const [amount, setAmount] = useState((r.total_price_cents / 100).toFixed(2));
  const [note, setNote] = useState("");
  const cents = Math.round((parseFloat(amount.replace(",", ".")) || 0) * 100);
  const preview = splitCosts(cents, r.total_units, r.participants);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirm the purchase</DialogTitle>
          <DialogDescription>Enter what you actually paid. Everyone's share is recalculated from the receipt.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="paid">Amount paid</Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground">$</span>
              <Input id="paid" inputMode="decimal" className="pl-7 text-lg font-semibold" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pnote">Note (optional)</Label>
            <Input id="pnote" placeholder="e.g. It's on the kitchen shelf" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          </div>
          <div className="rounded-2xl bg-muted/60 p-3">
            {preview.map((p) => (
              <div key={p.user_id} className="flex justify-between py-1 text-sm">
                <span>
                  {p.profile.full_name} <span className="text-muted-foreground">· {formatUnits(p.units, r.share_mode, r.unit_label)}</span>
                </span>
                <span className="font-semibold tabular-nums">{formatMoney(p.cost_cents)}</span>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Back
          </Button>
          <Button disabled={cents <= 0 || complete.isPending} onClick={() => complete.mutate({ id: r.id, cents, note: note || null }, { onSuccess: () => onOpenChange(false) })}>
            {complete.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            Mark as completed
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const FLOW: RequestStatus[] = ["open", "fully_matched", "purchasing", "completed"];

export function Lifecycle({ r, buyerName }: { r: RequestView; buyerName: string | null }) {
  const terminal = r.status === "cancelled" || r.status === "expired";
  const idx = FLOW.indexOf(r.status);
  const sub: Partial<Record<RequestStatus, string>> = {
    open: `Posted ${timeAgo(r.created_at)}`,
    fully_matched: "100% of the item allocated",
    purchasing: buyerName
      ? r.status === "completed"
        ? `${buyerName} bought it`
        : `${buyerName} ${buyerName === "You" ? "are" : "is"} buying it`
      : "Someone volunteers to buy",
    completed: r.purchase ? `Bought for ${formatMoney(r.purchase.actual_total_cents)} · ${timeAgo(r.purchase.purchased_at)}` : "Bought and shared",
  };
  return (
    <Card className="p-5">
      <h3 className="mb-4 text-sm font-semibold">Progress</h3>
      <ol className="relative space-y-4">
        {FLOW.map((s, i) => {
          const done = !terminal && (i < idx || r.status === "completed");
          const current = !terminal && i === idx && r.status !== "completed";
          return (
            <li key={s} className="relative flex gap-3">
              {i < FLOW.length - 1 && <span className={cn("absolute top-6 left-[11px] h-[calc(100%-4px)] w-0.5", done ? "bg-primary" : "bg-border")} />}
              <span
                className={cn(
                  "relative z-10 grid size-6 shrink-0 place-items-center rounded-full border-2 text-[10px] transition",
                  done && "border-primary bg-primary text-primary-foreground",
                  current && "border-primary bg-card text-primary ring-4 ring-primary/15",
                  !done && !current && "border-border bg-card text-muted-foreground",
                )}
              >
                {done ? <Check className="size-3.5" /> : i + 1}
              </span>
              <div className={cn("pt-0.5", !done && !current && "opacity-50")}>
                <div className="text-sm font-medium">{STATUSES[s].label}</div>
                <div className="text-xs text-muted-foreground">{current || done ? sub[s] : STATUSES[s].hint}</div>
              </div>
            </li>
          );
        })}
      </ol>
      {terminal && (
        <div className={cn("mt-4 rounded-xl px-3 py-2 text-sm ring-1 ring-inset", STATUSES[r.status].className)}>
          <b>{STATUSES[r.status].label}</b> — {STATUSES[r.status].hint}
        </div>
      )}
    </Card>
  );
}

export function Fact({ icon, label, value, sub, urgent }: { icon: React.ReactNode; label: string; value: string; sub?: string; urgent?: boolean }) {
  return (
    <div className="flex gap-3 bg-card p-4 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
      {icon}
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-semibold">{value}</div>
        {sub && <div className={cn("text-xs", urgent ? "font-medium text-orange-600 dark:text-orange-400" : "text-muted-foreground")}>{sub}</div>}
      </div>
    </div>
  );
}

export function DetailsSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
      <Skeleton className="h-56 rounded-2xl" />
    </div>
  );
}
