import { Plus, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState, PageHeader } from "@/components/requests/bits";
import { JoinDialog } from "@/components/requests/JoinDialog";
import { RequestCard, RequestCardSkeleton } from "@/components/requests/RequestCard";
import { Button } from "@/components/ui/button";
import { Card, Input, Label } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Slider } from "@/components/ui/radix";
import { useRequests } from "@/hooks/queries";
import { useNow } from "@/hooks/useNow";
import { formatNumber, formatPercent } from "@/i18n/format";
import { CATEGORIES, CATEGORY_KEYS, STATUSES } from "@/lib/categories";
import { applyFilters } from "@/lib/filters";
import { PLACEHOLDER_KEYS } from "@/lib/placeholders";
import { cn } from "@/lib/utils";
import type { Category, RequestFilters, RequestStatus, RequestView } from "@/types";

const DEFAULTS = { category: "all", status: "open", deadline: "any", sort: "deadline", minAvailablePct: 0 } as const;

export function ExplorePage() {
  const { t } = useTranslation();
  const { data, isPending } = useRequests();
  const [params, setParams] = useSearchParams();
  const [joining, setJoining] = useState<RequestView | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const now = useNow();

  const key = params.toString();
  const filters: RequestFilters = useMemo(() => {
    const p = new URLSearchParams(key);
    const max = Number(p.get("max"));
    return {
      search: p.get("q") ?? "",
      category: (p.get("category") as Category | "all") ?? DEFAULTS.category,
      status: (p.get("status") as RequestFilters["status"]) ?? DEFAULTS.status,
      deadline: (p.get("deadline") as RequestFilters["deadline"]) ?? DEFAULTS.deadline,
      sort: (p.get("sort") as RequestFilters["sort"]) ?? DEFAULTS.sort,
      minAvailablePct: Number(p.get("min") ?? 0) || 0,
      maxPriceCents: p.get("max") && Number.isFinite(max) && max >= 0 ? Math.round(max * 100) : null,
    };
  }, [key]);
  const set = (k: string, value: string | null, def?: string) => {
    const next = new URLSearchParams(params);
    if (value === null || value === "" || value === def) next.delete(k);
    else next.set(k, value);
    setParams(next, { replace: true });
  };

  const results = useMemo(() => applyFilters(data ?? [], filters, now), [data, now, filters]);
  const activeFilterCount = ["category", "status", "deadline", "min", "max"].filter((k) => params.has(k)).length;

  return (
    <div>
      <PageHeader
        title={t("explore.title")}
        description={t("explore.description")}
        actions={
          <Button asChild>
            <Link to="/new">
              <Plus /> {t("nav.create")}
            </Link>
          </Button>
        }
      />

      <div className="sticky top-16 z-10 -mx-4 space-y-3 bg-background/85 px-4 py-3 backdrop-blur-lg sm:mx-0 sm:px-0">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={filters.search}
              onChange={(e) => set("q", e.target.value)}
              placeholder={t("explore.searchPlaceholder")}
              className="rounded-full ps-10 pe-10"
              aria-label={t("explore.searchLabel")}
              dir="auto"
            />
            {filters.search && (
              <button
                type="button"
                className="absolute end-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:bg-muted"
                onClick={() => set("q", null)}
                aria-label={t("explore.clearSearch")}
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <Button
            variant={showFilters ? "secondary" : "outline"}
            className="h-11"
            onClick={() => setShowFilters((s) => !s)}
            aria-expanded={showFilters}
          >
            <SlidersHorizontal /> <span className="hidden sm:inline">{t("explore.filters")}</span>
            {activeFilterCount > 0 && (
              <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground">
                {formatNumber(activeFilterCount)}
              </span>
            )}
          </Button>
        </div>

        <fieldset className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <legend className="sr-only">{t("create.category")}</legend>
          <Chip active={filters.category === "all"} onClick={() => set("category", null)}>
            {t("explore.all")}
          </Chip>
          {CATEGORY_KEYS.map((c) => {
            const Icon = CATEGORIES[c].icon;
            return (
              <Chip key={c} active={filters.category === c} onClick={() => set("category", filters.category === c ? null : c)}>
                <Icon className="size-3.5" /> {t(`category.${c}`)}
              </Chip>
            );
          })}
        </fieldset>

        {showFilters && (
          <Card className="grid gap-4 p-4 animate-in fade-in-0 slide-in-from-top-2 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-2">
              <Label>{t("explore.status")}</Label>
              <Select value={filters.status} onValueChange={(v) => set("status", v, DEFAULTS.status)}>
                <SelectTrigger aria-label={t("explore.status")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("explore.anyStatus")}</SelectItem>
                  <SelectItem value="active">{t("explore.allActive")}</SelectItem>
                  {(Object.keys(STATUSES) as RequestStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`status.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("explore.deadline")}</Label>
              <Select value={filters.deadline} onValueChange={(v) => set("deadline", v, DEFAULTS.deadline)}>
                <SelectTrigger aria-label={t("explore.deadline")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">{t("explore.anyTime")}</SelectItem>
                  <SelectItem value="today">{t("explore.endsToday")}</SelectItem>
                  <SelectItem value="24h">{t("explore.next24h")}</SelectItem>
                  <SelectItem value="week">{t("explore.thisWeek")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="max-price">{t("explore.maxPrice")}</Label>
              <Input
                id="max-price"
                type="number"
                min={0}
                inputMode="decimal"
                placeholder={t("explore.noLimit")}
                value={params.get("max") ?? ""}
                onChange={(e) => set("max", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("explore.minAvailable", { pct: formatPercent(filters.minAvailablePct ?? 0) })}</Label>
              <Slider
                value={[filters.minAvailablePct ?? 0]}
                min={0}
                max={90}
                step={10}
                onValueChange={([v]) => set("min", String(v), "0")}
                aria-label={t("explore.minAvailable", { pct: formatPercent(filters.minAvailablePct ?? 0) })}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("explore.sortBy")}</Label>
              <Select value={filters.sort} onValueChange={(v) => set("sort", v, DEFAULTS.sort)}>
                <SelectTrigger aria-label={t("explore.sortBy")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deadline">{t("explore.sortDeadline")}</SelectItem>
                  <SelectItem value="newest">{t("explore.sortNewest")}</SelectItem>
                  <SelectItem value="price_asc">{t("explore.sortPrice")}</SelectItem>
                  <SelectItem value="available">{t("explore.sortAvailable")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {activeFilterCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="justify-self-start sm:col-span-2 lg:col-span-5"
                onClick={() => setParams(params.get("q") ? { q: params.get("q")! } : {}, { replace: true })}
              >
                <X /> {t("explore.reset")}
              </Button>
            )}
          </Card>
        )}
      </div>

      <p className="mt-2 mb-4 text-sm text-muted-foreground" aria-live="polite" data-testid="results-count">
        {isPending ? t("app.loading") : t("explore.results", { count: results.length })}
      </p>

      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {PLACEHOLDER_KEYS.slice(0, 6).map((key) => (
            <RequestCardSkeleton key={key} />
          ))}
        </div>
      ) : results.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {results.map((r) => (
            <RequestCard key={r.id} request={r} onJoin={setJoining} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<SearchX />}
          title={t("explore.emptyTitle")}
          description={t("explore.emptyBody")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => setParams({}, { replace: true })}>
                {t("common.clearAll")}
              </Button>
              <Button asChild>
                <Link to={`/new${filters.search ? `?name=${encodeURIComponent(filters.search)}` : ""}`}>
                  <Plus /> {t("nav.create")}
                </Link>
              </Button>
            </div>
          }
        />
      )}

      <JoinDialog
        request={joining && (data?.find((r) => r.id === joining.id) ?? joining)}
        open={!!joining}
        onOpenChange={(o) => !o && setJoining(null)}
      />
    </div>
  );
}

function Chip({ active, className, ...props }: React.ComponentProps<"button"> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition",
        active
          ? "border-foreground bg-foreground text-background"
          : "bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
