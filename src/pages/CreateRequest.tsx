import type { TFunction } from "i18next";
import { Bell, Hash, ImagePlus, Loader2, Percent, Sparkles, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CategoryBadge, CategoryTile, MemberAvatar, PageHeader } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import { Card, Input, Label, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Slider } from "@/components/ui/radix";
import { useSession } from "@/context/session";
import { useCreateRequest, useMembers } from "@/hooks/queries";
import { formatUnits, parseAmountToCents } from "@/i18n/format";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/categories";
import { pct, shareCost } from "@/lib/share-math";
import { cn, firstName, formatDeadline, formatMoney, toLocalInput } from "@/lib/utils";
import {
  type CreateField,
  type CreateFormValues,
  effectiveTotalUnits,
  MAX_NAME_LENGTH,
  MAX_UNITS,
  toCreateInput,
  validateCreateForm,
} from "@/lib/validation";
import type { Category, ShareMode } from "@/types";

type TemplateKey = "bread" | "milk" | "coffee" | "fruit" | "office";
const TEMPLATE_KEYS: TemplateKey[] = ["bread", "milk", "coffee", "fruit", "office"];

function template(key: string | null, t: TFunction): Partial<CreateFormValues> {
  switch (key) {
    case "bread":
      return {
        item_name: t("create.templates.bread"),
        category: "food",
        price: "6",
        share_mode: "percent",
        creator_units: 50,
        description: t("create.templates.breadDescription"),
      };
    case "milk":
      return {
        item_name: t("create.templates.milk"),
        category: "beverages",
        price: "14.40",
        share_mode: "quantity",
        total_units: 6,
        unit_label: t("create.templates.milkUnit"),
        creator_units: 2,
      };
    case "coffee":
      return { item_name: t("create.templates.coffee"), category: "beverages", price: "24", share_mode: "percent", creator_units: 50 };
    case "fruit":
      return { item_name: t("create.templates.fruit"), category: "groceries", price: "8", share_mode: "percent", creator_units: 50 };
    case "office":
      return {
        item_name: t("create.templates.office"),
        category: "office",
        price: "18",
        share_mode: "quantity",
        total_units: 24,
        unit_label: t("create.templates.officeUnit"),
        creator_units: 8,
      };
    default:
      return {};
  }
}

function quickDeadlines(now = new Date()) {
  const inHours = (h: number) => new Date(now.getTime() + h * 3600e3);
  const at = (dayOffset: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const opts = [
    { key: "in1h", date: inHours(1) },
    { key: "in3h", date: inHours(3) },
    { key: "today5", date: at(0, 17) },
    { key: "tomorrowNoon", date: at(1, 12) },
    { key: "in3days", date: at(3, 17) },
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
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useSession();
  const { data: members } = useMembers();
  const create = useCreateRequest();
  const fileRef = useRef<HTMLInputElement>(null);
  const [touched, setTouched] = useState(false);

  const [f, setF] = useState<CreateFormValues>(() => ({
    item_name: params.get("name") ?? "",
    description: "",
    category: "food",
    price: "",
    share_mode: "percent",
    total_units: 6,
    unit_label: t("create.defaultUnit"),
    creator_units: 50,
    deadline: toLocalInput(quickDeadlines()[2]?.date ?? new Date(Date.now() + 3 * 3600e3)),
    store: "",
    notes: "",
    image_url: null,
    ...template(params.get("template"), t),
  }));
  const up = <K extends keyof CreateFormValues>(k: K, v: CreateFormValues[K]) => setF((s) => ({ ...s, [k]: v }));

  const totalUnits = Math.max(2, effectiveTotalUnits(f) || 2);
  const creatorUnits = Math.min(Math.max(1, f.creator_units), totalUnits - 1);
  const priceCents = parseAmountToCents(f.price) ?? 0;
  const remaining = totalUnits - creatorUnits;
  const unitsFmt = (n: number) => formatUnits(n, f.share_mode, f.unit_label);
  const othersCount = Math.max(0, (members?.length ?? 1) - 1);

  // Validate what will actually be submitted (slider-clamped creator share).
  const errors = useMemo(() => validateCreateForm({ ...f, creator_units: creatorUnits }), [f, creatorUnits]);

  const setMode = (mode: ShareMode) =>
    setF((s) => ({
      ...s,
      share_mode: mode,
      creator_units:
        mode === "percent"
          ? Math.round(pct(Math.min(s.creator_units, s.total_units - 1), s.total_units)) || 50
          : Math.max(1, Math.min(s.total_units - 1, Math.round((s.creator_units / 100) * s.total_units))),
    }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length) {
      toast.error(t("create.fixFields"));
      return;
    }
    create.mutate(toCreateInput({ ...f, creator_units: creatorUnits }), {
      onSuccess: (r) => {
        toast.success(t("create.posted"), { description: t("create.postedBody", { count: othersCount }) });
        navigate(`/requests/${r.id}`, { replace: true });
      },
    });
  };

  const err = (k: CreateField) =>
    touched &&
    errors[k] && (
      <p className="text-xs font-medium text-destructive" role="alert" id={`${k}-error`}>
        {t(errors[k].key, errors[k].params ?? {})}
      </p>
    );
  const invalid = (k: CreateField) => (touched && errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});

  return (
    <div>
      <PageHeader title={t("create.title")} description={t("create.description")} />
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_360px]" noValidate>
        <div className="min-w-0 space-y-6">
          {/* Templates */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              <Sparkles className="size-4 text-primary" /> {t("create.quickStart")}
            </span>
            {TEMPLATE_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setF((s) => ({ ...s, ...template(k, t) }))}
                className="cursor-pointer rounded-full border bg-card px-3 py-1 text-sm transition hover:border-primary/50 hover:bg-accent"
              >
                {t(`create.templates.${k}`)}
              </button>
            ))}
          </div>

          <Card className="space-y-5 p-5">
            <h2 className="font-semibold">{t("create.item")}</h2>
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
                      toast.error(t("create.imageError"));
                    }
                    e.target.value = "";
                  }}
                />
                {f.image_url ? (
                  <div className="group relative">
                    <img src={f.image_url} alt="" className="size-24 rounded-2xl object-cover" />
                    <button
                      type="button"
                      onClick={() => up("image_url", null)}
                      className="absolute -end-2 -top-2 cursor-pointer rounded-full bg-card p-1.5 shadow ring-1 ring-border"
                      aria-label={t("create.removePhoto")}
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed text-xs text-muted-foreground transition hover:border-primary/50 hover:text-primary"
                  >
                    <ImagePlus className="size-6" /> {t("create.photo")}
                    <span className="text-[10px]">{t("common.optional")}</span>
                  </button>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <Label htmlFor="name">{t("create.name")}</Label>
                <Input
                  id="name"
                  autoFocus
                  dir="auto"
                  placeholder={t("create.namePlaceholder")}
                  value={f.item_name}
                  onChange={(e) => up("item_name", e.target.value)}
                  maxLength={MAX_NAME_LENGTH}
                  {...invalid("item_name")}
                />
                {err("item_name")}
                <Textarea
                  dir="auto"
                  placeholder={t("create.descriptionPlaceholder")}
                  aria-label={t("create.descriptionPlaceholder")}
                  value={f.description}
                  onChange={(e) => up("description", e.target.value)}
                  rows={2}
                  maxLength={300}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>{t("create.category")}</Label>
                <Select value={f.category} onValueChange={(v) => up("category", v as Category)}>
                  <SelectTrigger aria-label={t("create.category")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_KEYS.map((c) => {
                      const Icon = CATEGORIES[c].icon;
                      return (
                        <SelectItem key={c} value={c}>
                          <span className="flex items-center gap-2">
                            <Icon className={CATEGORIES[c].text} /> {t(`category.${c}`)}
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="price">{t("create.price")}</Label>
                <div className="relative" dir="ltr">
                  <span className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                  <Input
                    id="price"
                    inputMode="decimal"
                    placeholder="6.00"
                    className="ps-7"
                    value={f.price}
                    onChange={(e) => up("price", e.target.value.replace(/[^\d.,٫۰-۹]/g, ""))}
                    {...invalid("price")}
                  />
                </div>
                {err("price")}
              </div>
            </div>
          </Card>

          <Card className="space-y-5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">{t("create.split")}</h2>
              <fieldset className="inline-flex rounded-full bg-muted p-1">
                <legend className="sr-only">{t("create.split")}</legend>
                {(["percent", "quantity"] as const).map((m) => (
                  <label
                    key={m}
                    className={cn(
                      "flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                      f.share_mode === m ? "bg-card shadow-sm" : "text-muted-foreground",
                    )}
                  >
                    <input
                      type="radio"
                      name="share-mode"
                      value={m}
                      checked={f.share_mode === m}
                      onChange={() => setMode(m)}
                      className="sr-only"
                    />
                    {m === "percent" ? <Percent className="size-3.5" /> : <Hash className="size-3.5" />}
                    {m === "percent" ? t("create.byPercent") : t("create.byQuantity")}
                  </label>
                ))}
              </fieldset>
            </div>

            {f.share_mode === "quantity" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="units">{t("create.totalQuantity")}</Label>
                  <Input
                    id="units"
                    type="number"
                    min={2}
                    max={MAX_UNITS}
                    value={Number.isFinite(f.total_units) && f.total_units ? f.total_units : ""}
                    onChange={(e) => up("total_units", Math.floor(Number(e.target.value)))}
                    {...invalid("units")}
                  />
                  {err("units")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="unit-label">{t("create.unit")}</Label>
                  <Input
                    id="unit-label"
                    dir="auto"
                    placeholder={t("create.unitPlaceholder")}
                    value={f.unit_label}
                    onChange={(e) => up("unit_label", e.target.value)}
                    maxLength={20}
                  />
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-muted/60 p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted-foreground">{t("create.iWant")}</span>
                <span className="text-2xl font-bold tabular-nums" data-testid="creator-units">
                  {unitsFmt(creatorUnits)}
                </span>
              </div>
              <Slider
                className="mt-3"
                value={[creatorUnits]}
                min={1}
                max={totalUnits - 1}
                step={1}
                onValueChange={([v]) => up("creator_units", v!)}
                aria-label={t("create.iWant")}
              />
              {err("creator_units")}
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-card p-3">
                  <div className="text-xs text-muted-foreground">{t("create.youPay")}</div>
                  <div className="text-lg font-semibold text-primary">{formatMoney(shareCost(priceCents, creatorUnits, totalUnits))}</div>
                </div>
                <div className="rounded-xl bg-card p-3">
                  <div className="text-xs text-muted-foreground">{t("create.availableForOthers")}</div>
                  <div className="text-lg font-semibold">
                    {unitsFmt(remaining)}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      · {formatMoney(shareCost(priceCents, remaining, totalUnits))}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card className="space-y-5 p-5">
            <h2 className="font-semibold">{t("create.whenWhere")}</h2>
            <div className="space-y-2">
              <Label htmlFor="deadline">{t("create.deadline")}</Label>
              <div className="flex flex-wrap gap-2">
                {quickDeadlines().map((q) => {
                  const v = toLocalInput(q.date);
                  return (
                    <button
                      key={q.key}
                      type="button"
                      aria-pressed={f.deadline === v}
                      onClick={() => up("deadline", v)}
                      className={cn(
                        "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition",
                        f.deadline === v ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/50",
                      )}
                    >
                      {t(`create.deadlines.${q.key}`)}
                    </button>
                  );
                })}
              </div>
              <Input
                id="deadline"
                type="datetime-local"
                value={f.deadline}
                min={toLocalInput(new Date())}
                onChange={(e) => up("deadline", e.target.value)}
                className="sm:max-w-xs"
                {...invalid("deadline")}
              />
              {err("deadline")}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="store">{t("create.store")}</Label>
                <Input
                  id="store"
                  dir="auto"
                  placeholder={t("create.storePlaceholder")}
                  value={f.store}
                  onChange={(e) => up("store", e.target.value)}
                  maxLength={80}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="notes">{t("create.notes")}</Label>
                <Input
                  id="notes"
                  dir="auto"
                  placeholder={t("create.notesPlaceholder")}
                  value={f.notes}
                  onChange={(e) => up("notes", e.target.value)}
                  maxLength={200}
                />
              </div>
            </div>
          </Card>
        </div>

        {/* Live preview */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("create.preview")}</div>
          <Card className="overflow-hidden">
            <div className="flex gap-4 p-4">
              <CategoryTile category={f.category} image={f.image_url} className="size-16 shrink-0" />
              <div className="min-w-0">
                <div className="truncate font-semibold" dir="auto">
                  {f.item_name || t("create.yourItem")}
                </div>
                <CategoryBadge category={f.category} />
                <div className="mt-1 text-lg font-bold">{formatMoney(priceCents)}</div>
              </div>
            </div>
            <div className="px-4">
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full transition-all"
                  style={{ width: `${pct(creatorUnits, totalUnits)}%`, backgroundColor: user.avatar_color }}
                />
              </div>
              <div className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <MemberAvatar profile={user} className="size-5 text-[9px]" /> {t("create.youShare", { units: unitsFmt(creatorUnits) })}
                </span>
                <span className="font-medium text-primary">{t("create.openUnits", { units: unitsFmt(remaining) })}</span>
              </div>
            </div>
            <div className="m-4 rounded-xl border border-dashed bg-accent/40 p-3 text-sm">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-primary">
                <Bell className="size-3.5" /> {t("create.coworkersSee")}
              </div>
              “
              {t("notifications.types.new_request.body", {
                actor: firstName(user.full_name),
                item: f.item_name || t("create.thisItem"),
                units: unitsFmt(remaining),
                cost: formatMoney(shareCost(priceCents, remaining, totalUnits)),
              })}
              ”
            </div>
            <div className="px-4 pb-4 text-xs text-muted-foreground">
              {t("create.deadlineLine", {
                date:
                  f.deadline && !Number.isNaN(new Date(f.deadline).getTime()) ? formatDeadline(new Date(f.deadline).toISOString()) : "—",
              })}
            </div>
          </Card>
          <Button type="submit" size="lg" className="mt-4 w-full" disabled={create.isPending} data-testid="create-submit">
            {create.isPending ? <Loader2 className="animate-spin" /> : <Bell />}
            {t("create.submit", { count: othersCount })}
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">{t("create.cancelHint")}</p>
        </aside>
      </form>
    </div>
  );
}
