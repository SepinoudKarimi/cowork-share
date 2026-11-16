import { useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Bell, ImagePlus, Loader2, Percent, Hash, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, Input, Label, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Slider } from "@/components/ui/radix";
import { CategoryBadge, CategoryTile, MemberAvatar, PageHeader } from "@/components/requests/bits";
import { useSession } from "@/context/session";
import { useCreateRequest, useMembers } from "@/hooks/queries";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/categories";
import { formatUnits, pct, shareCost } from "@/lib/share-math";
import { cn, firstName, formatDeadline, formatMoney, toLocalInput } from "@/lib/utils";
import type { Category, ShareMode } from "@/types";

interface FormState {
  item_name: string;
  description: string;
  category: Category;
  price: string;
  share_mode: ShareMode;
  total_units: number;
  unit_label: string;
  creator_units: number;
  deadline: string;
  store: string;
  notes: string;
  image_url: string | null;
}

const TEMPLATES: Record<string, Partial<FormState>> = {
  bread: { item_name: "Sourdough loaf", category: "food", price: "6", share_mode: "percent", creator_units: 50, description: "A whole loaf is too much for me — half each?" },
  milk: { item_name: "Oat milk, 6-pack", category: "beverages", price: "14.40", share_mode: "quantity", total_units: 6, unit_label: "cartons", creator_units: 2 },
  coffee: { item_name: "Coffee beans, 1kg", category: "beverages", price: "24", share_mode: "percent", creator_units: 50 },
  fruit: { item_name: "Whole watermelon", category: "groceries", price: "8", share_mode: "percent", creator_units: 50 },
  office: { item_name: "Sticky notes mega pack", category: "office", price: "18", share_mode: "quantity", total_units: 24, unit_label: "pads", creator_units: 8 },
};

function quickDeadlines(now = new Date()) {
  const inHours = (h: number) => new Date(now.getTime() + h * 3600e3);
  const at = (dayOffset: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const opts = [
    { label: "In 1 hour", date: inHours(1) },
    { label: "In 3 hours", date: inHours(3) },
    { label: "Today 5 PM", date: at(0, 17) },
    { label: "Tomorrow noon", date: at(1, 12) },
    { label: "In 3 days", date: at(3, 17) },
  ];
  return opts.filter((o) => o.date.getTime() > now.getTime() + 10 * 60e3);
}

/** Downscale an image file to a compact JPEG data URL (keeps the demo database small). */
async function fileToDataUrl(file: File, max = 640): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

export function CreateRequestPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useSession();
  const { data: members } = useMembers();
  const create = useCreateRequest();
  const fileRef = useRef<HTMLInputElement>(null);
  const [touched, setTouched] = useState(false);

  const [f, setF] = useState<FormState>(() => {
    const defaults: FormState = {
      item_name: params.get("name") ?? "",
      description: "",
      category: "food",
      price: "",
      share_mode: "percent",
      total_units: 6,
      unit_label: "pieces",
      creator_units: 50,
      deadline: toLocalInput(quickDeadlines()[2]?.date ?? new Date(Date.now() + 3 * 3600e3)),
      store: "",
      notes: "",
      image_url: null,
    };
    return { ...defaults, ...TEMPLATES[params.get("template") ?? ""] };
  });
  const up = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  const totalUnits = f.share_mode === "percent" ? 100 : Math.max(2, Math.floor(f.total_units) || 2);
  const creatorUnits = Math.min(Math.max(1, f.creator_units), totalUnits - 1);
  const priceCents = Math.round((parseFloat(f.price.replace(",", ".")) || 0) * 100);
  const remaining = totalUnits - creatorUnits;
  const unitsFmt = (n: number) => formatUnits(n, f.share_mode, f.unit_label || "units");
  const othersCount = (members?.length ?? 1) - 1;

  const errors = useMemo(() => {
    const e: Partial<Record<"item_name" | "price" | "deadline" | "units", string>> = {};
    if (!f.item_name.trim()) e.item_name = "What are you buying?";
    if (priceCents <= 0) e.price = "Enter the estimated total price.";
    if (!f.deadline || new Date(f.deadline).getTime() <= Date.now()) e.deadline = "Pick a time in the future.";
    if (f.share_mode === "quantity" && (!Number.isInteger(f.total_units) || f.total_units < 2)) e.units = "At least 2 units so it can be shared.";
    return e;
  }, [f, priceCents]);

  const setMode = (mode: ShareMode) =>
    setF((s) => ({
      ...s,
      share_mode: mode,
      creator_units: mode === "percent" ? Math.round(pct(Math.min(s.creator_units, s.total_units - 1), s.total_units)) || 50 : Math.max(1, Math.round((s.creator_units / 100) * s.total_units)),
    }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length) {
      toast.error("Please fix the highlighted fields.");
      return;
    }
    create.mutate(
      {
        item_name: f.item_name,
        description: f.description,
        category: f.category,
        image_url: f.image_url,
        total_price_cents: priceCents,
        share_mode: f.share_mode,
        total_units: totalUnits,
        unit_label: f.unit_label,
        creator_units: creatorUnits,
        deadline: new Date(f.deadline).toISOString(),
        store: f.store || null,
        notes: f.notes || null,
      },
      {
        onSuccess: (r) => {
          toast.success("Request posted!", { description: `${othersCount} members at your space were notified.` });
          navigate(`/requests/${r.id}`, { replace: true });
        },
      },
    );
  };

  const err = (k: keyof typeof errors) => touched && errors[k] && <p className="text-xs font-medium text-destructive">{errors[k]}</p>;

  return (
    <div>
      <PageHeader title="Create a sharing request" description="Tell your coworkers what you're buying and how much you need." />
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_360px]" noValidate>
        <div className="space-y-6">
          {/* Templates */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              <Sparkles className="size-4 text-primary" /> Quick start:
            </span>
            {Object.entries(TEMPLATES).map(([k, t]) => (
              <button
                key={k}
                type="button"
                onClick={() => setF((s) => ({ ...s, ...t, description: t.description ?? s.description }))}
                className="cursor-pointer rounded-full border bg-card px-3 py-1 text-sm transition hover:border-primary/50 hover:bg-accent"
              >
                {t.item_name}
              </button>
            ))}
          </div>

          <Card className="space-y-5 p-5">
            <h2 className="font-semibold">The item</h2>
            <div className="flex gap-4">
              <div className="shrink-0">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      up("image_url", await fileToDataUrl(file));
                    } catch {
                      toast.error("Couldn't read that image.");
                    }
                    e.target.value = "";
                  }}
                />
                {f.image_url ? (
                  <div className="group relative">
                    <img src={f.image_url} alt="" className="size-24 rounded-2xl object-cover" />
                    <button type="button" onClick={() => up("image_url", null)} className="absolute -top-2 -right-2 cursor-pointer rounded-full bg-card p-1.5 shadow ring-1 ring-border" aria-label="Remove photo">
                      <Trash2 className="size-3.5 text-destructive" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed text-xs text-muted-foreground transition hover:border-primary/50 hover:text-primary"
                  >
                    <ImagePlus className="size-6" /> Photo
                    <span className="text-[10px]">(optional)</span>
                  </button>
                )}
              </div>
              <div className="flex-1 space-y-2">
                <Label htmlFor="name">Item name</Label>
                <Input id="name" autoFocus placeholder="e.g. Sourdough loaf" value={f.item_name} onChange={(e) => up("item_name", e.target.value)} aria-invalid={touched && !!errors.item_name} maxLength={80} />
                {err("item_name")}
                <Textarea placeholder="Short description (optional)" value={f.description} onChange={(e) => up("description", e.target.value)} rows={2} maxLength={300} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Category</Label>
                <Select value={f.category} onValueChange={(v) => up("category", v as Category)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_KEYS.map((c) => {
                      const Icon = CATEGORIES[c].icon;
                      return (
                        <SelectItem key={c} value={c}>
                          <span className="flex items-center gap-2">
                            <Icon className={CATEGORIES[c].text} /> {CATEGORIES[c].label}
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="price">Total estimated price</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground">$</span>
                  <Input id="price" inputMode="decimal" placeholder="6.00" className="pl-7" value={f.price} onChange={(e) => up("price", e.target.value.replace(/[^\d.,]/g, ""))} aria-invalid={touched && !!errors.price} />
                </div>
                {err("price")}
              </div>
            </div>
          </Card>

          <Card className="space-y-5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">How should it be split?</h2>
              <div className="inline-flex rounded-full bg-muted p-1">
                {(["percent", "quantity"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cn(
                      "flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition",
                      f.share_mode === m ? "bg-card shadow-sm" : "text-muted-foreground",
                    )}
                  >
                    {m === "percent" ? <Percent className="size-3.5" /> : <Hash className="size-3.5" />}
                    {m === "percent" ? "By percentage" : "By quantity"}
                  </button>
                ))}
              </div>
            </div>

            {f.share_mode === "quantity" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="units">Total quantity</Label>
                  <Input
                    id="units"
                    type="number"
                    min={2}
                    max={1000}
                    value={f.total_units || ""}
                    onChange={(e) => up("total_units", Math.min(1000, Math.floor(Number(e.target.value))))}
                    aria-invalid={touched && !!errors.units}
                  />
                  {err("units")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="unit-label">Unit</Label>
                  <Input id="unit-label" placeholder="eggs, cartons, pads…" value={f.unit_label} onChange={(e) => up("unit_label", e.target.value)} maxLength={20} />
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-muted/60 p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted-foreground">I want</span>
                <span className="text-2xl font-bold tabular-nums">{unitsFmt(creatorUnits)}</span>
              </div>
              <Slider className="mt-3" value={[creatorUnits]} min={1} max={totalUnits - 1} step={1} onValueChange={([v]) => up("creator_units", v!)} />
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-card p-3">
                  <div className="text-xs text-muted-foreground">You pay (est.)</div>
                  <div className="text-lg font-semibold text-primary">{formatMoney(shareCost(priceCents, creatorUnits, totalUnits))}</div>
                </div>
                <div className="rounded-xl bg-card p-3">
                  <div className="text-xs text-muted-foreground">Available for others</div>
                  <div className="text-lg font-semibold">
                    {unitsFmt(remaining)} <span className="text-sm font-normal text-muted-foreground">· {formatMoney(shareCost(priceCents, remaining, totalUnits))}</span>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card className="space-y-5 p-5">
            <h2 className="font-semibold">When & where</h2>
            <div className="space-y-2">
              <Label htmlFor="deadline">Purchase deadline</Label>
              <div className="flex flex-wrap gap-2">
                {quickDeadlines().map((q) => {
                  const v = toLocalInput(q.date);
                  return (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => up("deadline", v)}
                      className={cn(
                        "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition",
                        f.deadline === v ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/50",
                      )}
                    >
                      {q.label}
                    </button>
                  );
                })}
              </div>
              <Input id="deadline" type="datetime-local" value={f.deadline} min={toLocalInput(new Date())} onChange={(e) => up("deadline", e.target.value)} aria-invalid={touched && !!errors.deadline} className="sm:max-w-xs" />
              {err("deadline")}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="store">Store or location (optional)</Label>
                <Input id="store" placeholder="e.g. Bakery downstairs" value={f.store} onChange={(e) => up("store", e.target.value)} maxLength={80} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="notes">Notes (optional)</Label>
                <Input id="notes" placeholder="Pickup, how to divide, etc." value={f.notes} onChange={(e) => up("notes", e.target.value)} maxLength={200} />
              </div>
            </div>
          </Card>
        </div>

        {/* Live preview */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Preview</div>
          <Card className="overflow-hidden">
            <div className="flex gap-4 p-4">
              <CategoryTile category={f.category} image={f.image_url} className="size-16 shrink-0" />
              <div className="min-w-0">
                <div className="truncate font-semibold">{f.item_name || "Your item"}</div>
                <CategoryBadge category={f.category} />
                <div className="mt-1 text-lg font-bold">{formatMoney(priceCents)}</div>
              </div>
            </div>
            <div className="px-4">
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full transition-all" style={{ width: `${pct(creatorUnits, totalUnits)}%`, backgroundColor: user.avatar_color }} />
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <MemberAvatar profile={user} className="size-5 text-[9px]" /> You · {unitsFmt(creatorUnits)}
                </span>
                <span>
                  <b className="text-primary">{unitsFmt(remaining)}</b> open
                </span>
              </div>
            </div>
            <div className="m-4 rounded-xl border border-dashed bg-accent/40 p-3 text-sm">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-primary">
                <Bell className="size-3.5" /> Coworkers will see
              </div>
              “{firstName(user.full_name)} wants to buy {f.item_name || "this item"} and is looking for someone to share the remaining {unitsFmt(remaining)}. Join and pay only{" "}
              {formatMoney(shareCost(priceCents, remaining, totalUnits))}!”
            </div>
            <div className="px-4 pb-4 text-xs text-muted-foreground">Deadline: {f.deadline ? formatDeadline(new Date(f.deadline).toISOString()) : "—"}</div>
          </Card>
          <Button type="submit" size="lg" className="mt-4 w-full" disabled={create.isPending}>
            {create.isPending ? <Loader2 className="animate-spin" /> : <Bell />}
            Post & notify {othersCount > 0 ? `${othersCount} members` : "members"}
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">You can cancel any time before it's purchased.</p>
        </aside>
      </form>
    </div>
  );
}
