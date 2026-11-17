import { Link, Outlet, useParams } from "@tanstack/react-router";
import { Archive } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useSpace } from "@/hooks/queries";
import { rememberSpace } from "@/lib/spaces";

/** Wraps every /spaces/:spaceId page: remembers the Space, shows in-Space tabs on phones and the archived banner. */
export function SpaceLayout() {
  const { t } = useTranslation();
  const { spaceId } = useParams({ from: "/_app/spaces/$spaceId" });
  const { data } = useSpace(spaceId);

  useEffect(() => rememberSpace(spaceId), [spaceId]);
  if (!data) return null;

  const tabs = [
    { to: "/spaces/$spaceId/dashboard", label: t("nav.spaceDashboard") },
    { to: "/spaces/$spaceId/requests", label: t("nav.requests"), exact: true },
    { to: "/spaces/$spaceId/members", label: t("nav.members") },
    { to: "/spaces/$spaceId/settings", label: t("nav.spaceSettings") },
  ] as const;

  return (
    <div>
      <nav
        aria-label={t("nav.spaceNav", { space: data.space.name })}
        className="scrollbar-none -mx-4 mb-5 flex gap-1 overflow-x-auto px-4 md:hidden"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            params={{ spaceId }}
            activeOptions={{ exact: "exact" in tab }}
            className="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition data-[status=active]:bg-foreground data-[status=active]:text-background"
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {data.space.archived_at && (
        <div
          className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          role="status"
        >
          <Archive className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">{t("spaces.archivedTitle")}</p>
            <p>{t("spaces.archivedBody")}</p>
          </div>
        </div>
      )}
      <Outlet />
    </div>
  );
}
