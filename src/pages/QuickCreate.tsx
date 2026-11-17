import { Link, Navigate } from "@tanstack/react-router";
import { ArrowRight, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EmptyState, PageHeader } from "@/components/requests/bits";
import { SpaceAvatar } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { useSpaces } from "@/hooks/queries";
import { lastSpaceId } from "@/lib/spaces";

/** Step 1 of the quick "create a request" flow: pick the Space (skipped when there's only one). */
export function QuickCreatePage() {
  const { t } = useTranslation();
  const { data: spaces = [] } = useSpaces();
  const live = spaces.filter((s) => !s.archived_at);
  if (live.length === 1) return <Navigate to="/spaces/$spaceId/requests/new" params={{ spaceId: live[0]!.id }} replace />;
  if (live.length === 0)
    return (
      <EmptyState
        icon={<Plus />}
        title={t("quickCreate.noSpaceTitle")}
        description={t("quickCreate.noSpaceBody")}
        action={
          <Button asChild>
            <Link to="/spaces/new">{t("spaces.create")}</Link>
          </Button>
        }
      />
    );
  const last = lastSpaceId();
  const sorted = [...live].sort((a, b) => Number(b.id === last) - Number(a.id === last));
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title={t("quickCreate.title")} description={t("quickCreate.body")} />
      <ul className="space-y-2">
        {sorted.map((s) => (
          <li key={s.id}>
            <Link
              to="/spaces/$spaceId/requests/new"
              params={{ spaceId: s.id }}
              className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition hover:border-primary/50 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <SpaceAvatar space={s} className="size-11 text-xl" />
              <span className="min-w-0 flex-1">
                <bdi dir="auto" className="block truncate font-semibold">
                  {s.name}
                </bdi>
                <span className="text-xs text-muted-foreground">
                  {t("common.members", { count: s.member_count })} · {s.currency}
                </span>
              </span>
              {s.id === last && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">{t("quickCreate.last")}</span>
              )}
              <ArrowRight className="size-4 text-muted-foreground rtl:-scale-x-100" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
