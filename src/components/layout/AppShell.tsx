import { useQueryClient } from "@tanstack/react-query";
import { Activity, Bell, Compass, Home, LogOut, Moon, Plus, RefreshCw, Sun, User, UserRoundCog } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "@/api";
import { LanguageMenu } from "@/components/LanguageSwitcher";
import { MemberAvatar } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/radix";
import { useSession } from "@/context/session";
import { useMembers, useUnreadCount } from "@/hooks/queries";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { formatNumber } from "@/i18n/format";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", key: "home", icon: Home, end: true },
  { to: "/explore", key: "explore", icon: Compass },
  { to: "/activity", key: "activity", icon: Activity },
  { to: "/notifications", key: "notifications", icon: Bell },
  { to: "/profile", key: "profile", icon: User },
] as const;

function Logo() {
  const { t } = useTranslation();
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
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

function UserMenu() {
  const { t } = useTranslation();
  const { user, space } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: members } = useMembers();

  const switchTo = async (id: string, name: string) => {
    await api.switchUser?.(id);
    await qc.resetQueries();
    toast.success(t("nav.actingAs", { name }), { description: t("nav.actingAsHint") });
  };

  const signOut = async () => {
    await api.signOut();
    navigate("/");
    // Drop everything cached for this member; the session provider then shows the sign-in screen.
    qc.setQueryData(["session"], null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "session" });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex cursor-pointer items-center gap-2 rounded-full p-0.5 pe-2 transition outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="user-menu"
      >
        <MemberAvatar profile={user} className="size-8 text-xs" />
        <span className="hidden text-sm font-medium lg:inline">{user.full_name.split(" ")[0]}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>
          <div className="font-semibold text-foreground">{user.full_name}</div>
          <div>{space.name}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profile">
            <UserRoundCog /> {t("nav.menuProfile")}
          </Link>
        </DropdownMenuItem>
        {api.kind === "demo" && members && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("nav.actAs")}</DropdownMenuLabel>
            <div className="max-h-56 overflow-y-auto">
              {members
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

function UnreadBadge({ count, className }: { count: number; className?: string }) {
  return (
    <span className={cn("rounded-full bg-orange-500 px-1.5 text-[11px] font-bold text-white", className)}>
      {count > 9 ? `${formatNumber(9)}+` : formatNumber(count)}
    </span>
  );
}

function BellLink({ className }: { className?: string }) {
  const { t } = useTranslation();
  const unread = useUnreadCount();
  return (
    <Button asChild variant="ghost" size="icon" className={cn("relative", className)}>
      <Link to="/notifications" aria-label={unread ? t("nav.notificationsUnread", { count: unread }) : t("nav.notifications")}>
        <Bell className="size-5" />
        {unread > 0 && <UnreadBadge count={unread} className="absolute end-0.5 top-0.5 ring-2 ring-background animate-in zoom-in-50" />}
      </Link>
    </Button>
  );
}

export function AppShell() {
  useRealtimeSync();
  const { t } = useTranslation();
  const { space } = useSession();
  const unread = useUnreadCount();
  const [dark, setDark] = useTheme();
  const { pathname } = useLocation();

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll to the top whenever the route changes
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e bg-card/60 px-4 py-5 backdrop-blur md:flex">
        <div className="px-2">
          <Logo />
          <div className="mt-4 rounded-xl bg-accent/70 px-3 py-2 text-xs">
            <div className="font-semibold text-accent-foreground">{space.name}</div>
            <div className="text-muted-foreground">{space.city}</div>
          </div>
        </div>
        <nav className="mt-6 flex flex-col gap-1" aria-label={t("nav.mainNav")}>
          {NAV.map(({ to, key, icon: Icon, ...rest }) => (
            <NavLink
              key={to}
              to={to}
              end={"end" in rest}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                  isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )
              }
            >
              <Icon className="size-[18px]" />
              {t(`nav.${key}`)}
              {to === "/notifications" && unread > 0 && <UnreadBadge count={unread} className="ms-auto" />}
            </NavLink>
          ))}
        </nav>
        <Button asChild size="lg" className="mt-6">
          <Link to="/new">
            <Plus /> {t("nav.create")}
          </Link>
        </Button>
        <div className="mt-auto rounded-2xl border bg-gradient-to-br from-primary/10 to-transparent p-4 text-xs text-muted-foreground">
          <div className="mb-1 font-semibold text-foreground">{t("app.tagline")}</div>
          {t("app.taglineBody")}
        </div>
      </aside>

      <div className="md:ps-64">
        {/* Top bar */}
        <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-lg">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="md:hidden">
              <Logo />
            </div>
            <div className="hidden text-sm text-muted-foreground md:block">
              {api.kind === "demo" && <span className="rounded-full border bg-card px-2.5 py-1 text-xs">{t("app.demoBadge")}</span>}
            </div>
            <div className="flex items-center gap-1">
              <LanguageMenu />
              <Button variant="ghost" size="icon" onClick={() => setDark(!dark)} aria-label={t("nav.toggleTheme")}>
                {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
              </Button>
              <BellLink className="md:hidden" />
              <UserMenu />
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 md:pb-12">
          <div key={pathname} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden"
        aria-label={t("nav.mainNav")}
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2">
          {[NAV[0], NAV[1], null, NAV[2], NAV[4]].map((item) =>
            item ? (
              <NavLink
                key={item.to}
                to={item.to}
                end={"end" in item}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium",
                    isActive ? "text-primary" : "text-muted-foreground",
                  )
                }
              >
                <item.icon className="size-5" />
                {item.key === "activity" ? t("nav.activityShort") : t(`nav.${item.key}`)}
              </NavLink>
            ) : (
              <Link
                key="new"
                to="/new"
                className="-mt-5 flex flex-col items-center gap-0.5 pb-2 text-[11px] font-medium text-primary"
                aria-label={t("nav.create")}
              >
                <span className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 shadow-primary/30 ring-background transition active:scale-95">
                  <Plus className="size-6" />
                </span>
              </Link>
            ),
          )}
        </div>
      </nav>
    </div>
  );
}
