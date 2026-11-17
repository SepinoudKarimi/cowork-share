import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import {
  Activity,
  Bell,
  Home,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  UserRoundCog,
  Users,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api } from "@/api";
import { LanguageMenu } from "@/components/LanguageSwitcher";
import { MemberAvatar } from "@/components/requests/bits";
import { SpaceSwitcher } from "@/components/spaces/SpaceSwitcher";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/radix";
import { qk, sessionQuery, useSession, useSpaces, useUnreadCount } from "@/hooks/queries";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { currentLanguage, isSupportedLanguage, setLanguage } from "@/i18n";
import { formatNumber } from "@/i18n/format";
import { lastSpaceId } from "@/lib/spaces";
import { cn } from "@/lib/utils";

function Logo() {
  const { t } = useTranslation();
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-lg">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="9" className="fill-primary" />
        <path d="M16 7a9 9 0 1 0 9 9h-9z" fill="#fff" />
        <path d="M18 5v9h9a9 9 0 0 0-9-9z" fill="#a7f3d0" />
      </svg>
      <span className="text-lg font-bold tracking-tight">{t("app.name")}</span>
    </Link>
  );
}

function useTheme() {
  const [dark, setDark] = useState(() => {
    try {
      const saved = localStorage.getItem("sharebite:theme");
      return saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("sharebite:theme", dark ? "dark" : "light");
    } catch {
      /* ignore */
    }
  }, [dark]);
  return [dark, setDark] as const;
}

/** Members carry their language on their profile: apply it on every device they sign in on. */
function useProfileLanguage() {
  const { user } = useSession();
  useEffect(() => {
    if (isSupportedLanguage(user.locale) && user.locale !== currentLanguage()) void setLanguage(user.locale);
  }, [user.locale]);
}

function UnreadBadge({ count, className }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <span className={cn("rounded-full bg-orange-500 px-1.5 text-[11px] leading-[18px] font-bold text-white", className)}>
      {count > 9 ? `${formatNumber(9)}+` : formatNumber(count)}
    </span>
  );
}

const navItem =
  "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground [&_svg]:size-[18px] data-[status=active]:bg-primary/10 data-[status=active]:text-primary";

interface NavProps {
  to: string;
  params?: Record<string, string>;
  icon: ReactNode;
  label: string;
  exact?: boolean;
  children?: ReactNode;
}

function SideLink({ to, params, icon, label, exact, children }: NavProps) {
  return (
    // biome-ignore lint/suspicious/noExplicitAny: route paths come from the fixed nav tables in this file
    <Link to={to as any} params={params as any} activeOptions={{ exact: !!exact }} className={navItem}>
      {icon}
      <span className="flex-1">{label}</span>
      {children}
    </Link>
  );
}

function MobileTab({ to, params, icon, label, exact, children }: NavProps) {
  return (
    <Link
      // biome-ignore lint/suspicious/noExplicitAny: route paths come from the fixed nav tables in this file
      to={to as any}
      // biome-ignore lint/suspicious/noExplicitAny: see above
      params={params as any}
      activeOptions={{ exact: !!exact }}
      className="relative flex flex-col items-center gap-0.5 py-2.5 text-muted-foreground data-[status=active]:text-primary [&_svg]:size-5"
    >
      {icon}
      <span className="max-w-full truncate">{label}</span>
      {children}
    </Link>
  );
}

function UserMenu() {
  const { t } = useTranslation();
  const { user } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: people } = useQuery({ queryKey: qk.demoMembers, queryFn: () => api.listDemoMembers!(), enabled: api.kind === "demo" });

  const switchTo = async (id: string, name: string) => {
    await api.switchUser?.(id);
    await qc.resetQueries();
    await navigate({ to: "/" });
    toast.success(t("nav.actingAs", { name }), { description: t("nav.actingAsHint") });
  };

  const signOut = async () => {
    await api.signOut();
    qc.setQueryData(sessionQuery.queryKey, null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "session" });
    await navigate({ to: "/sign-in" });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex cursor-pointer items-center gap-2 rounded-full p-0.5 pe-2 transition outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
        data-testid="user-menu"
        aria-label={t("nav.account")}
      >
        <MemberAvatar profile={user} className="size-8 text-xs" />
        <span className="hidden text-sm font-medium lg:inline">{user.full_name.split(" ")[0]}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>
          <div className="font-semibold text-foreground">
            <bdi>{user.full_name}</bdi>
          </div>
          <div className="truncate">{user.title}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <UserRoundCog /> {t("nav.settings")}
          </Link>
        </DropdownMenuItem>
        {api.kind === "demo" && people && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("nav.actAs")}</DropdownMenuLabel>
            <div className="max-h-56 overflow-y-auto">
              {people
                .filter((m) => m.id !== user.id)
                .map((m) => (
                  <DropdownMenuItem key={m.id} onSelect={() => void switchTo(m.id, m.full_name)}>
                    <MemberAvatar profile={m} className="size-6 text-[10px]" /> <bdi>{m.full_name}</bdi>
                  </DropdownMenuItem>
                ))}
            </div>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut className="rtl:-scale-x-100" /> {t("nav.signOut")}
        </DropdownMenuItem>
        {api.kind === "demo" && (
          <DropdownMenuItem
            onSelect={async () => {
              await api.resetDemo?.();
              window.location.assign("/");
            }}
          >
            <RefreshCw /> {t("nav.resetDemo")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell() {
  useRealtimeSync();
  useProfileLanguage();
  const { t } = useTranslation();
  const { spaceId } = useParams({ strict: false });
  const { data: spaces = [] } = useSpaces();
  const unread = useUnreadCount();
  const [dark, setDark] = useTheme();
  const active = spaces.find((s) => s.id === spaceId);
  // Mobile "Requests" tab: the active Space, else the last one used, else the Spaces list.
  const requestsSpace =
    active?.id ?? spaces.find((s) => s.id === lastSpaceId() && !s.archived_at)?.id ?? spaces.find((s) => !s.archived_at)?.id;
  const canCreateHere = active && !active.archived_at;

  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col gap-5 overflow-y-auto border-e bg-card/60 px-4 py-5 backdrop-blur md:flex">
        <div className="px-2">
          <Logo />
        </div>
        <SpaceSwitcher />
        {active && (
          <nav aria-label={t("nav.spaceNav", { space: active.name })} className="flex flex-col gap-1">
            <p className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("nav.thisSpace")}</p>
            <SideLink
              to="/spaces/$spaceId/dashboard"
              params={{ spaceId: active.id }}
              icon={<LayoutDashboard />}
              label={t("nav.spaceDashboard")}
            />
            <SideLink
              to="/spaces/$spaceId/requests"
              params={{ spaceId: active.id }}
              icon={<ListChecks />}
              label={t("nav.requests")}
              exact
            />
            <SideLink to="/spaces/$spaceId/members" params={{ spaceId: active.id }} icon={<Users />} label={t("nav.members")} />
            <SideLink to="/spaces/$spaceId/settings" params={{ spaceId: active.id }} icon={<Settings />} label={t("nav.spaceSettings")} />
            {canCreateHere && (
              <Button asChild className="mt-2">
                <Link to="/spaces/$spaceId/requests/new" params={{ spaceId: active.id }}>
                  <Plus /> {t("nav.create")}
                </Link>
              </Button>
            )}
          </nav>
        )}
        <nav aria-label={t("nav.mainNav")} className="flex flex-col gap-1">
          {active && <p className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("nav.everywhere")}</p>}
          <SideLink to="/" icon={<Home />} label={t("nav.home")} exact />
          <SideLink to="/spaces" icon={<LayoutGrid />} label={t("nav.spaces")} exact />
          <SideLink to="/activity" icon={<Activity />} label={t("nav.activity")} />
          <SideLink to="/notifications" icon={<Bell />} label={t("nav.notifications")}>
            <UnreadBadge count={unread} />
          </SideLink>
          <SideLink to="/settings" icon={<Settings />} label={t("nav.settings")} />
          {!active && (
            <Button asChild className="mt-2">
              <Link to="/new">
                <Plus /> {t("nav.create")}
              </Link>
            </Button>
          )}
        </nav>
        <div className="mt-auto rounded-2xl border bg-gradient-to-br from-primary/10 to-transparent p-4 text-xs text-muted-foreground">
          <div className="mb-1 font-semibold text-foreground">{t("app.tagline")}</div>
          {t("app.taglineBody")}
        </div>
      </aside>

      <div className="md:ps-64">
        <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-lg">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2 md:hidden">
              <SpaceSwitcher compact />
            </div>
            <div className="hidden text-sm text-muted-foreground md:block">
              {api.kind === "demo" && <span className="rounded-full border bg-card px-2.5 py-1 text-xs">{t("app.demoBadge")}</span>}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <LanguageMenu />
              <Button variant="ghost" size="icon" onClick={() => setDark(!dark)} aria-label={t("nav.toggleTheme")}>
                {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
              </Button>
              <UserMenu />
            </div>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pt-6 pb-28 outline-none sm:px-6 md:pb-12">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden"
        aria-label={t("nav.mainNav")}
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2 text-[11px] font-medium">
          <MobileTab to="/" exact icon={<Home />} label={t("nav.home")} />
          {requestsSpace ? (
            <MobileTab to="/spaces/$spaceId/requests" params={{ spaceId: requestsSpace }} icon={<ListChecks />} label={t("nav.requests")} />
          ) : (
            <MobileTab to="/spaces" icon={<LayoutGrid />} label={t("nav.spaces")} />
          )}
          {canCreateHere ? (
            <Link
              to="/spaces/$spaceId/requests/new"
              params={{ spaceId: active.id }}
              className="-mt-5 flex flex-col items-center pb-2 text-primary"
              aria-label={t("nav.create")}
              data-testid="mobile-create"
            >
              <Fab />
            </Link>
          ) : (
            <Link
              to="/new"
              className="-mt-5 flex flex-col items-center pb-2 text-primary"
              aria-label={t("nav.create")}
              data-testid="mobile-create"
            >
              <Fab />
            </Link>
          )}
          <MobileTab to="/activity" icon={<Activity />} label={t("nav.activityShort")} />
          <MobileTab to="/notifications" icon={<Bell />} label={t("nav.notificationsShort")}>
            <UnreadBadge count={unread} className="absolute -top-1 start-1/2 ms-1" />
          </MobileTab>
        </div>
      </nav>
    </div>
  );
}

function Fab() {
  return (
    <span className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 shadow-primary/30 ring-background transition active:scale-95">
      <Plus className="size-6" />
    </span>
  );
}
