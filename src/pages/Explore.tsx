import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Plus, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState, PageHeader } from "@/components/requests/bits";
import { JoinDialog } from "@/components/requests/JoinDialog";
import { RequestCard } from "@/components/requests/RequestCard";
import { Button } from "@/components/ui/button";
import { Card, Input, Label } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Slider } from "@/components/ui/radix";
import { useRequests, useSpace } from "@/hooks/queries";
import { useNow } from "@/hooks/useNow";
import { currencySymbol, formatNumber, formatPercent } from "@/i18n/format";
import { CATEGORIES, CATEGORY_KEYS, STATUSES } from "@/lib/categories";
import { applyFilters, filtersFromSearch, type RequestSearch } from "@/lib/filters";
import { cn } from "@/lib/utils";
import type { RequestStatus, RequestView } from "@/types";

export function ExplorePage() {
  const { t } = useTranslation();
  const { spaceId } = useParams({ from: "/_app/spaces/$spaceId/requests/" });
  const search = useSearch({ from: "/_app/spaces/$spaceId/requests/" });
  const navigate = useNavigate({ from: "/spaces/$spaceId/requests/" });
  const { data: detail } = useSpace(spaceId);
  const { data = [], isPending } = useRequests(spaceId);
  const [joining, setJoining] = useState<RequestView | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const now = useNow();

  const filters = useMemo(() => filtersFromSearch(search), [search]);
  const results = useMemo(() => applyFilters(data, filters, now), [data, now, filters]);
  const set = (patch: Partial<RequestSearch>) => void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const activeFilterCount = (["category", "status", "deadline", "min", "max"] as const).filter((k) => search[k] !== undefined).length;
  const archived = !!detail?.space.archived_at;

  return (
    <div>
      <PageHeader
        title={t("explore.title")}
        description={t("explore.description", { space: detail?.space.name ?? "" })}
        actions={
          !archived && (
            <Button asChild>
              <Link to="/spaces/$spaceId/requests/new" params={{ spaceId }}>
                <Plus /> {t("nav.create")}
              </Link>
            </Button>
          )
        }
      />

      <div className="sticky top-16 z-10 -mx-4 space-y-3 bg-background/85 px-4 py-3 backdrop-blur-lg sm:mx-0 sm:px-0">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={search.q ?? ""}
              onChange={(e) => set({ q: e.target.value || undefined })}
              placeholder={t("explore.searchPlaceholder")}
              className="rounded-full ps-10 pe-10"
              aria-label={t("explore.searchLabel")}
              dir="auto"
            />
            {search.q && (
              <button
                type="button"
                className="absolute end-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:bg-muted"
                onClick={() => set({ q: undefined })}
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
          <Chip active={filters.category === "all"} onClick={() => set({ category: undefined })}>
            {t("explore.all")}
          </Chip>
          {CATEGORY_KEYS.map((c) => {
            const Icon = CATEGORIES[c].icon;
            return (
              <Chip key={c} active={filters.category === c} onClick={() => set({ category: filters.category === c ? undefined : c })}>
                <Icon className="size-3.5" aria-hidden /> {t(`category.${c}`)}
              </Chip>
            );
          })}
        </fieldset>

        {showFilters && (
          <Card className="grid gap-4 p-4 animate-in fade-in-0 slide-in-from-top-2 motion-reduce:animate-none sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-2">
              <Label>{t("explore.status")}</Label>
              <Select
                value={filters.status}
                onValueChange={(v) => set({ status: v === "open" ? undefined : (v as RequestSearch["status"]) })}
              >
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
              <Select
                value={filters.deadline}
                onValueChange={(v) => set({ deadline: v === "any" ? undefined : (v as RequestSearch["deadline"]) })}
              >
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
              <Label htmlFor="max-price">{t("explore.maxPrice", { symbol: currencySymbol(detail?.space.currency ?? "USD") })}</Label>
              <Input
                id="max-price"
                type="number"
                min={0}
                inputMode="decimal"
                placeholder={t("explore.noLimit")}
                value={search.max ?? ""}
                onChange={(e) => set({ max: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })}
              />
            </div>
            <div className="space-y-2">
              <Label id="min-available">{t("explore.minAvailable", { pct: formatPercent(filters.minAvailablePct ?? 0) })}</Label>
              <Slider
                value={[filters.minAvailablePct ?? 0]}
                min={0}
                max={90}
                step={10}
                onValueChange={([v]) => set({ min: v ? v : undefined })}
                aria-labelledby="min-available"
              />
            </div>
            <div className="space-y-2">
              <Label>{t("explore.sortBy")}</Label>
              <Select
                value={filters.sort}
                onValueChange={(v) => set({ sort: v === "deadline" ? undefined : (v as RequestSearch["sort"]) })}
              >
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
                onClick={() => void navigate({ search: { q: search.q }, replace: true })}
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

      {results.length ? (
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
              <Button variant="outline" onClick={() => void navigate({ search: {}, replace: true })}>
                {t("common.clearAll")}
              </Button>
              {!archived && (
                <Button asChild>
                  <Link to="/spaces/$spaceId/requests/new" params={{ spaceId }} search={search.q ? { name: search.q } : {}}>
                    <Plus /> {t("nav.create")}
                  </Link>
                </Button>
              )}
            </div>
          }
        />
      )}

      <JoinDialog
        request={joining && (data.find((r) => r.id === joining.id) ?? joining)}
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
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        active
          ? "border-foreground bg-foreground text-background"
          : "bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
