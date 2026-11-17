import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { Bell, ChevronDown, Divide, Droplet, Hash, ImagePlus, Lightbulb, Loader2, Percent, Scale, Star, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { CategoryTile, MemberAvatar, PageHeader } from "@/components/requests/bits";
import { SpaceAvatar } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card, Input, Label, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Slider } from "@/components/ui/radix";
import {
  requestQuery,
  useCreateRequest,
  useFavorites,
  useRequests,
  useSaveFavorite,
  useSession,
  useSpace,
  useSpaces,
} from "@/hooks/queries";
import { currencySymbol, formatDeadline, formatMoney, formatUnits, parseAmountToCents } from "@/i18n/format";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/categories";
import { downscaleImage } from "@/lib/images";
import { findSimilarRequests } from "@/lib/matching";
import {
  type DisplayUnit,
  fromBaseUnits,
  niceUnits,
  pct,
  preferredDisplayUnit,
  SHARE_MODES,
  shareCost,
  toBaseUnits,
} from "@/lib/share-math";
import { cn, firstName, toLocalInput } from "@/lib/utils";
import {
  type CreateField,
  type CreateFormValues,
  effectiveTotalUnits,
  MAX_NAME_LENGTH,
  toCreateInput,
  validateCreateForm,
} from "@/lib/validation";
import type { Category, FavoriteItem, RequestView, ShareMode } from "@/types";

type TemplateKey = "bread" | "milk" | "coffee" | "fruit" | "office" | "rice";

function template(key: string | undefined, t: TFunction): Partial<CreateFormValues> {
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
      return {
        item_name: t("create.templates.coffee"),
        category: "beverages",
        price: "24",
        share_mode: "weight",
        total_units: 1000,
        creator_units: 500,
      };
    case "fruit":
      return {
        item_name: t("create.templates.fruit"),
        category: "groceries",
        price: "8",
        share_mode: "equal",
        total_units: 2,
        creator_units: 1,
      };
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
    case "rice":
      return {
        item_name: t("create.templates.rice"),
        category: "groceries",
        price: "12.50",
        share_mode: "weight",
        total_units: 5000,
        creator_units: 2000,
      };
    default:
      return {};
  }
}

function fromRequest(
  r: Pick<
    RequestView | FavoriteItem,
    "item_name" | "category" | "share_mode" | "total_units" | "unit_label" | "total_price_cents" | "store"
  >,
): Partial<CreateFormValues> {
  const half = r.share_mode === "percent" ? 50 : Math.max(1, Math.floor(r.total_units / 2));
  return {
    item_name: r.item_name,
    category: r.category,
    price: (r.total_price_cents / 100).toFixed(2),
    share_mode: r.share_mode,
    total_units: r.total_units,
    unit_label: r.share_mode === "quantity" ? r.unit_label : "",
    creator_units: half,
    store: r.store ?? "",
  };
}

function quickDeadlines(now = new Date()) {
  const inHours = (h: number) => new Date(now.getTime() + h * 3600e3);
  const at = (dayOffset: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  return [
    { key: "in1h", date: inHours(1) },
    { key: "in3h", date: inHours(3) },
    { key: "today5", date: at(0, 17) },
    { key: "tomorrowNoon", date: at(1, 12) },
    { key: "in3days", date: at(3, 17) },
  ].filter((o) => o.date.getTime() > now.getTime() + 10 * 60e3);
}

const MODES: { mode: ShareMode; icon: typeof Percent }[] = [
  { mode: "percent", icon: Percent },
  { mode: "quantity", icon: Hash },
  { mode: "weight", icon: Scale },
  { mode: "volume", icon: Droplet },
  { mode: "equal", icon: Divide },
];

export function CreateRequestPage() {
  const { t } = useTranslation();
  const { spaceId } = useParams({ from: "/_app/spaces/$spaceId/requests/new" });
  const search = useSearch({ from: "/_app/spaces/$spaceId/requests/new" });
  const navigate = useNavigate();
  const { user } = useSession();
  const { data: spaces = [] } = useSpaces();
  const { data: detail } = useSpace(spaceId);
  const { data: requests = [] } = useRequests(spaceId);
  const { data: favorites = [] } = useFavorites();
  const { data: repeatFrom } = useQuery({ ...requestQuery(search.repeat ?? ""), enabled: !!search.repeat });
  const create = useCreateRequest(spaceId);
  const saveFavorite = useSaveFavorite();
  const fileRef = useRef<HTMLInputElement>(null);
  const [touched, setTouched] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [asFavorite, setAsFavorite] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const currency = detail?.space.currency ?? "USD";

  const [f, setF] = useState<CreateFormValues>(() => {
    const fav = favorites.find((x) => x.id === search.favorite);
    return {
      item_name: search.name ?? "",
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
      ...template(search.template, t),
      ...(fav ? fromRequest(fav) : {}),
    };
  });
  // Recreating a past purchase ("repeat") once it has loaded.
  const [repeatApplied, setRepeatApplied] = useState(false);
  if (repeatFrom && !repeatApplied) {
    setRepeatApplied(true);
    setF((s) => ({ ...s, ...fromRequest(repeatFrom) }));
  }

  const [displayUnit, setDisplayUnit] = useState<DisplayUnit>(() =>
    f.share_mode === "weight" || f.share_mode === "volume" ? preferredDisplayUnit(f.share_mode, f.total_units) : "g",
  );
  const up = <K extends keyof CreateFormValues>(k: K, v: CreateFormValues[K]) => setF((s) => ({ ...s, [k]: v }));

  const totalUnits = Math.max(2, effectiveTotalUnits(f) || 2);
  const creatorUnits = Math.min(Math.max(1, f.creator_units), totalUnits - 1);
  const priceCents = parseAmountToCents(f.price) ?? 0;
  const remaining = totalUnits - creatorUnits;
  const unitsFmt = (n: number) => formatUnits(n, f.share_mode, f.unit_label);
  const money = (cents: number) => formatMoney(cents, currency);
  const othersCount = Math.max(0, (detail?.members.length ?? 1) - 1);
  const step = (f.share_mode === "weight" || f.share_mode === "volume") && totalUnits >= 200 ? 10 : 1;

  const errors = useMemo(() => validateCreateForm({ ...f, creator_units: creatorUnits }), [f, creatorUnits]);
  const suggestions = useMemo(
    () =>
      findSimilarRequests({ space_id: spaceId, item_name: f.item_name, category: f.category }, requests, user.id).filter(
        (m) => !dismissed.includes(m.request.id),
      ),
    [spaceId, f.item_name, f.category, requests, user.id, dismissed],
  );

  const setMode = (mode: ShareMode) =>
    setF((s) => {
      const defaults = SHARE_MODES[mode].defaultTotal;
      const total = mode === "percent" ? 100 : mode === s.share_mode ? s.total_units : defaults;
      const share =
        mode === "equal"
          ? 1
          : Math.max(
              1,
              niceUnits(mode, (total * pct(Math.min(s.creator_units, effectiveTotalUnits(s) - 1), effectiveTotalUnits(s))) / 100),
            );
      if (mode === "weight" || mode === "volume") setDisplayUnit(preferredDisplayUnit(mode, total));
      return { ...s, share_mode: mode, total_units: total, creator_units: Math.min(share, total - 1) };
    });

  const setTotalFromInput = (raw: string) => {
    const n = Number(raw.replace(",", "."));
    const base = f.share_mode === "weight" || f.share_mode === "volume" ? toBaseUnits(n || 0, displayUnit) : Math.floor(n || 0);
    up("total_units", base);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length) {
      toast.error(t("create.fixFields"));
      return;
    }
    const input = toCreateInput({ ...f, creator_units: creatorUnits });
    create.mutate(input, {
      onSuccess: (r) => {
        if (asFavorite)
          saveFavorite.mutate({
            item_name: r.item_name,
            category: r.category,
            share_mode: r.share_mode,
            total_units: r.total_units,
            unit_label: r.unit_label,
            total_price_cents: r.total_price_cents,
            store: r.store,
          });
        toast.success(t("create.posted"), { description: t("create.postedBody", { count: othersCount, space: detail?.space.name ?? "" }) });
        void navigate({ to: "/spaces/$spaceId/requests/$requestId", params: { spaceId, requestId: r.id }, replace: true });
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
  const invalid = (k: CreateField) => (touched && errors[k] ? { "aria-invalid": true as const, "aria-describedby": `${k}-error` } : {});
  const liveSpaces = spaces.filter((s) => !s.archived_at);

  return (
    <div>
      <PageHeader title={t("create.title")} description={t("create.description")} />
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_360px]" noValidate>
        <div className="min-w-0 space-y-6">
          {/* 1. Where */}
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <span className="text-sm font-medium" id="space-select-label">
              {t("create.whichSpace")}
            </span>
            <Select
              value={spaceId}
              onValueChange={(id) =>
                void navigate({ to: "/spaces/$spaceId/requests/new", params: { spaceId: id }, search: { name: f.item_name || undefined } })
              }
            >
              <SelectTrigger
                className="h-10 w-auto min-w-48 flex-1 sm:flex-none"
                aria-labelledby="space-select-label"
                data-testid="create-space-select"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {liveSpaces.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    <span className="flex items-center gap-2">
                      <SpaceAvatar space={s} className="size-5 rounded-md text-xs" /> <bdi>{s.name}</bdi>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">{t("create.notifiesSpace", { count: othersCount })}</span>
          </Card>

          {/* Quick start: favourites & templates */}
          {(favorites.length > 0 || !f.item_name) && (
            <div className="flex flex-wrap items-center gap-2">
              {favorites.slice(0, 4).map((fav) => (
                <button
                  key={fav.id}
                  type="button"
                  onClick={() => {
                    setF((s) => ({ ...s, ...fromRequest(fav) }));
                    if (fav.share_mode === "weight" || fav.share_mode === "volume")
                      setDisplayUnit(preferredDisplayUnit(fav.share_mode, fav.total_units));
                  }}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-sm transition hover:border-primary/50 hover:bg-accent"
                >
                  <Star className="size-3.5 fill-amber-400 text-amber-500" aria-hidden /> <bdi>{fav.item_name}</bdi>
                </button>
              ))}
              {(["bread", "milk", "coffee", "rice", "office"] as TemplateKey[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    const tpl = template(k, t);
                    setF((s) => ({ ...s, ...tpl, description: tpl.description ?? s.description }));
                    if (tpl.share_mode === "weight" || tpl.share_mode === "volume")
                      setDisplayUnit(preferredDisplayUnit(tpl.share_mode, tpl.total_units ?? 1000));
                  }}
                  className="cursor-pointer rounded-full border bg-card px-3 py-1 text-sm transition hover:border-primary/50 hover:bg-accent"
                >
                  {t(`create.templates.${k}`)}
                </button>
              ))}
            </div>
          )}

          {/* 2. What & how much */}
          <Card className="space-y-5 p-5">
            <div className="space-y-2">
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
            </div>

            {suggestions.length > 0 && (
              <div
                className="rounded-2xl border border-sky-200 bg-sky-50 p-3 dark:border-sky-900 dark:bg-sky-950/40"
                role="status"
                data-testid="match-suggestion"
              >
                <p className="flex items-center gap-2 text-sm font-medium text-sky-900 dark:text-sky-200">
                  <Lightbulb className="size-4" aria-hidden /> {t("create.matchTitle")}
                </p>
                <ul className="mt-2 space-y-2">
                  {suggestions.map(({ request: r }) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-2.5">
                      <CategoryTile category={r.category} className="size-9 rounded-lg" iconClass="size-4" />
                      <span className="min-w-0 flex-1 text-sm">
                        <bdi dir="auto" className="block truncate font-medium">
                          {r.item_name}
                        </bdi>
                        <span className="text-xs text-muted-foreground">
                          {t("create.matchBody", {
                            name: firstName(r.creator.full_name),
                            units: formatUnits(r.remaining_units, r.share_mode, r.unit_label),
                            cost: formatMoney(shareCost(r.total_price_cents, r.remaining_units, r.total_units), r.currency),
                          })}
                        </span>
                      </span>
                      <Button asChild size="sm">
                        <Link to="/spaces/$spaceId/requests/$requestId" params={{ spaceId, requestId: r.id }}>
                          {t("create.matchJoin")}
                        </Link>
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setDismissed((d) => [...d, r.id])}>
                        {t("create.matchDismiss")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="price">{t("create.price")}</Label>
                <div className="relative" dir="ltr">
                  <span className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                    {currencySymbol(currency)}
                  </span>
                  <Input
                    id="price"
                    inputMode="decimal"
                    placeholder="6.00"
                    className="ps-9"
                    value={f.price}
                    onChange={(e) => up("price", e.target.value.replace(/[^\d.,٫۰-۹]/g, ""))}
                    {...invalid("price")}
                  />
                </div>
                {err("price")}
              </div>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">{t("create.category")}</legend>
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
              </fieldset>
            </div>
          </Card>

          {/* 3. How to split */}
          <Card className="space-y-5 p-5">
            <fieldset>
              <legend className="mb-3 font-semibold">{t("create.split")}</legend>
              <div className="grid grid-cols-5 gap-1 rounded-2xl bg-muted p-1">
                {MODES.map(({ mode, icon: Icon }) => (
                  <label
                    key={mode}
                    className={cn(
                      "flex cursor-pointer flex-col items-center gap-1 rounded-xl px-1 py-2 text-center text-[11px] font-medium transition has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 sm:text-xs",
                      f.share_mode === mode ? "bg-card shadow-sm" : "text-muted-foreground",
                    )}
                  >
                    <input
                      type="radio"
                      name="share-mode"
                      value={mode}
                      checked={f.share_mode === mode}
                      onChange={() => setMode(mode)}
                      className="sr-only"
                    />
                    <Icon className="size-4" aria-hidden />
                    {t(`create.modes.${mode}`)}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{t(`create.modeHints.${f.share_mode}`)}</p>
            </fieldset>

            {f.share_mode !== "percent" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="units">{t(`create.totalLabel.${f.share_mode}`)}</Label>
                  <div className="flex gap-2">
                    <Input
                      id="units"
                      type="number"
                      inputMode="decimal"
                      min={f.share_mode === "weight" || f.share_mode === "volume" ? 0 : 2}
                      step={f.share_mode === "weight" || f.share_mode === "volume" ? "any" : 1}
                      value={
                        f.share_mode === "weight" || f.share_mode === "volume"
                          ? f.total_units
                            ? fromBaseUnits(f.total_units, displayUnit)
                            : ""
                          : f.total_units || ""
                      }
                      onChange={(e) => setTotalFromInput(e.target.value)}
                      {...invalid("units")}
                    />
                    {(f.share_mode === "weight" || f.share_mode === "volume") && (
                      <Select value={displayUnit} onValueChange={(u) => setDisplayUnit(u as DisplayUnit)}>
                        <SelectTrigger className="w-24" aria-label={t("create.unit")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SHARE_MODES[f.share_mode].units!.map((u) => (
                            <SelectItem key={u} value={u}>
                              {t(`units.${u}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  {err("units")}
                </div>
                {f.share_mode === "quantity" && (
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
                )}
              </div>
            )}

            <div className="rounded-2xl bg-muted/60 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-muted-foreground" id="creator-share-label">
                  {t("create.iWant")}
                </span>
                <output className="text-2xl font-bold tabular-nums" data-testid="creator-units">
                  {unitsFmt(creatorUnits)}
                </output>
              </div>
              <Slider
                className="mt-3"
                value={[creatorUnits]}
                min={1}
                max={totalUnits - 1}
                step={step}
                onValueChange={([v]) => up("creator_units", v!)}
                aria-labelledby="creator-share-label"
              />
              {err("creator_units")}
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-card p-3">
                  <div className="text-xs text-muted-foreground">{t("create.youPay")}</div>
                  <div className="text-lg font-semibold text-primary" data-testid="creator-cost">
                    {money(shareCost(priceCents, creatorUnits, totalUnits))}
                  </div>
                </div>
                <div className="rounded-xl bg-card p-3">
                  <div className="text-xs text-muted-foreground">{t("create.availableForOthers")}</div>
                  <div className="text-lg font-semibold">
                    {unitsFmt(remaining)}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      · {money(shareCost(priceCents, remaining, totalUnits))}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* 4. When */}
          <Card className="space-y-3 p-5">
            <Label htmlFor="deadline" className="font-semibold">
              {t("create.deadline")}
            </Label>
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
                      "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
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
          </Card>

          {/* Optional details, collapsed by default to keep the main flow short */}
          <Card className="p-0">
            <button
              type="button"
              className="flex w-full cursor-pointer items-center justify-between gap-2 p-5 text-start font-semibold"
              aria-expanded={moreOpen}
              aria-controls="more-details"
              onClick={() => setMoreOpen((o) => !o)}
            >
              {t("create.moreDetails")}
              <ChevronDown className={cn("size-4 transition", moreOpen && "rotate-180")} aria-hidden />
            </button>
            {moreOpen && (
              <div id="more-details" className="space-y-4 border-t p-5">
                <div className="flex gap-4">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) up("image_url", await downscaleImage(file).catch(() => null));
                      e.target.value = "";
                    }}
                  />
                  {f.image_url ? (
                    <div className="relative shrink-0">
                      <img src={f.image_url} alt="" className="size-20 rounded-2xl object-cover" />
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
                      className="flex size-20 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed text-xs text-muted-foreground transition hover:border-primary/50 hover:text-primary"
                    >
                      <ImagePlus className="size-6" aria-hidden /> {t("create.photo")}
                    </button>
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <Label htmlFor="description">{t("create.descriptionLabel")}</Label>
                    <Textarea
                      id="description"
                      dir="auto"
                      placeholder={t("create.descriptionPlaceholder")}
                      value={f.description}
                      onChange={(e) => up("description", e.target.value)}
                      rows={2}
                      maxLength={300}
                    />
                  </div>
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
              </div>
            )}
          </Card>
        </div>

        {/* Live preview + publish */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("create.preview")}</div>
          <Card className="overflow-hidden">
            <div className="flex gap-4 p-4">
              <CategoryTile category={f.category} image={f.image_url} className="size-16 shrink-0" />
              <div className="min-w-0">
                <div className="truncate font-semibold" dir="auto">
                  {f.item_name || t("create.yourItem")}
                </div>
                <div className="mt-1 text-lg font-bold">{money(priceCents)}</div>
              </div>
            </div>
            <div className="px-4">
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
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
                <Bell className="size-3.5" aria-hidden /> {t("create.coworkersSee")}
              </div>
              “
              {t("notifications.types.new_request.body", {
                actor: firstName(user.full_name),
                item: f.item_name || t("create.thisItem"),
                units: unitsFmt(remaining),
                cost: money(shareCost(priceCents, remaining, totalUnits)),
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
          <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={asFavorite}
              onChange={(e) => setAsFavorite(e.target.checked)}
              className="size-4 accent-[var(--primary)]"
            />
            <Star className="size-4 text-amber-500" aria-hidden /> {t("create.saveFavorite")}
          </label>
          <Button
            type="submit"
            size="lg"
            className="mt-4 w-full"
            disabled={create.isPending || !!detail?.space.archived_at}
            data-testid="create-submit"
          >
            {create.isPending ? <Loader2 className="animate-spin" /> : <Bell />}
            {t("create.submit", { count: othersCount })}
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">{t("create.cancelHint")}</p>
        </aside>
      </form>
    </div>
  );
}
