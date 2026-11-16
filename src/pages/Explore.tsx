import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input, Label } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Slider } from "@/components/ui/radix";
import { EmptyState, PageHeader, useNow } from "@/components/requests/bits";
import { RequestCard, RequestCardSkeleton } from "@/components/requests/RequestCard";
import { JoinDialog } from "@/components/requests/JoinDialog";
import { useRequests } from "@/hooks/queries";
import { CATEGORIES, CATEGORY_KEYS, STATUSES } from "@/lib/categories";
import { isActive, pct } from "@/lib/share-math";
import { cn } from "@/lib/utils";
import type { Category, RequestFilters, RequestStatus, RequestView } from "@/types";

const DEFAULTS = { category: "all", status: "open", deadline: "any", sort: "deadline", minAvailablePct: 0 } as const;

export function applyFilters(list: RequestView[], f: RequestFilters, now: number) {
  const q = f.search?.trim().toLowerCase();
  const horizon = { any: Infinity, today: endOfToday(now) - now, "24h": 864e5, week: 7 * 864e5 }[f.deadline ?? "any"];
  const out = list.filter((r) => {
    if (q && !`${r.item_name} ${r.description} ${r.store ?? ""} ${r.creator.full_name}`.toLowerCase().includes(q)) return false;
    if (f.category && f.category !== "all" && r.category !== f.category) return false;
    if (f.status === "active" ? !isActive(r) : f.status && f.status !== "all" && r.status !== f.status) return false;
    if (f.minAvailablePct && pct(r.remaining_units, r.total_units) < f.minAvailablePct) return false;
    if (f.maxPriceCents != null && r.total_price_cents > f.maxPriceCents) return false;
    if (horizon !== Infinity) {
      const ms = new Date(r.deadline).getTime() - now;
      if (ms < 0 || ms > horizon) return false;
    }
    return true;
  });
  const sorters: Record<NonNullable<RequestFilters["sort"]>, (a: RequestView, b: RequestView) => number> = {
    deadline: (a, b) => a.deadline.localeCompare(b.deadline),
    newest: (a, b) => b.created_at.localeCompare(a.created_at),
    price_asc: (a, b) => a.total_price_cents - b.total_price_cents,
    available: (a, b) => pct(b.remaining_units, b.total_units) - pct(a.remaining_units, a.total_units),
  };
  return out.sort(sorters[f.sort ?? "deadline"]);
}

function endOfToday(now: number) {
  const d = new Date(now);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function ExplorePage() {
  const { data, isPending } = useRequests();
  const [params, setParams] = useSearchParams();
  const [joining, setJoining] = useState<RequestView | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const now = useNow();

  const filters: RequestFilters = {
    search: params.get("q") ?? "",
    category: (params.get("category") as Category | "all") ?? DEFAULTS.category,
    status: (params.get("status") as RequestFilters["status"]) ?? DEFAULTS.status,
    deadline: (params.get("deadline") as RequestFilters["deadline"]) ?? DEFAULTS.deadline,
    sort: (params.get("sort") as RequestFilters["sort"]) ?? DEFAULTS.sort,
    minAvailablePct: Number(params.get("min") ?? 0),
    maxPriceCents: params.get("max") ? Number(params.get("max")) * 100 : null,
  };
  const set = (key: string, value: string | null, def?: string) => {
    const next = new URLSearchParams(params);
    if (value === null || value === "" || value === def) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const results = useMemo(() => applyFilters(data ?? [], filters, now), [data, now, params.toString()]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeFilterCount = ["category", "status", "deadline", "min", "max"].filter((k) => params.has(k)).length;

  return (
    <div>
      <PageHeader
        title="Explore"
        description="Find something to split with your coworkers."
        actions={
          <Button asChild>
            <Link to="/new">
              <Plus /> Create request
            </Link>
          </Button>
        }
      />

      <div className="sticky top-16 z-10 -mx-4 space-y-3 bg-background/85 px-4 py-3 backdrop-blur-lg sm:mx-0 sm:px-0">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={filters.search} onChange={(e) => set("q", e.target.value)} placeholder="Search bread, coffee, batteries…" className="rounded-full pl-10" aria-label="Search requests" />
            {filters.search && (
              <button className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:bg-muted" onClick={() => set("q", null)} aria-label="Clear search">
                <X className="size-4" />
              </button>
            )}
          </div>
          <Button variant={showFilters ? "secondary" : "outline"} className="h-11" onClick={() => setShowFilters((s) => !s)}>
            <SlidersHorizontal /> <span className="hidden sm:inline">Filters</span>
            {activeFilterCount > 0 && <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground">{activeFilterCount}</span>}
          </Button>
        </div>

        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <Chip active={filters.category === "all"} onClick={() => set("category", null)}>
            All
          </Chip>
          {CATEGORY_KEYS.map((c) => {
            const Icon = CATEGORIES[c].icon;
            return (
              <Chip key={c} active={filters.category === c} onClick={() => set("category", filters.category === c ? null : c)}>
                <Icon className="size-3.5" /> {CATEGORIES[c].label}
              </Chip>
            );
          })}
        </div>

        {showFilters && (
          <Card className="grid gap-4 p-4 animate-in fade-in-0 slide-in-from-top-2 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={filters.status} onValueChange={(v) => set("status", v, DEFAULTS.status)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any status</SelectItem>
                  <SelectItem value="active">All active</SelectItem>
                  {(Object.keys(STATUSES) as RequestStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>
                      {STATUSES[s].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Deadline</Label>
              <Select value={filters.deadline} onValueChange={(v) => set("deadline", v, DEFAULTS.deadline)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any time</SelectItem>
                  <SelectItem value="today">Ends today</SelectItem>
                  <SelectItem value="24h">Next 24 hours</SelectItem>
                  <SelectItem value="week">This week</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="max-price">Max total price ($)</Label>
              <Input id="max-price" type="number" min={0} inputMode="decimal" placeholder="No limit" value={params.get("max") ?? ""} onChange={(e) => set("max", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>
                Available share ≥ <span className="text-primary">{filters.minAvailablePct}%</span>
              </Label>
              <Slider value={[filters.minAvailablePct ?? 0]} min={0} max={90} step={10} onValueChange={([v]) => set("min", String(v), "0")} />
            </div>
            <div className="space-y-2">
              <Label>Sort by</Label>
              <Select value={filters.sort} onValueChange={(v) => set("sort", v, DEFAULTS.sort)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deadline">Deadline (soonest)</SelectItem>
                  <SelectItem value="newest">Newest</SelectItem>
                  <SelectItem value="price_asc">Price (low to high)</SelectItem>
                  <SelectItem value="available">Most available</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {activeFilterCount > 0 && (
              <Button variant="ghost" size="sm" className="justify-self-start sm:col-span-2 lg:col-span-5" onClick={() => setParams(params.get("q") ? { q: params.get("q")! } : {}, { replace: true })}>
                <X /> Reset filters
              </Button>
            )}
          </Card>
        )}
      </div>

      <p className="mt-2 mb-4 text-sm text-muted-foreground">
        {isPending ? "Loading…" : `${results.length} ${results.length === 1 ? "request" : "requests"}`}
      </p>

      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <RequestCardSkeleton key={i} />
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
          title="No matching requests"
          description="Try a different search or loosen your filters — or start the request yourself."
          action={
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setParams({}, { replace: true })}>
                Clear all
              </Button>
              <Button asChild>
                <Link to={`/new${filters.search ? `?name=${encodeURIComponent(filters.search)}` : ""}`}>
                  <Plus /> Create request
                </Link>
              </Button>
            </div>
          }
        />
      )}

      <JoinDialog request={joining && (data?.find((r) => r.id === joining.id) ?? joining)} open={!!joining} onOpenChange={(o) => !o && setJoining(null)} />
    </div>
  );
}

function Chip({ active, className, ...props }: React.ComponentProps<"button"> & { active: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition",
        active ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
