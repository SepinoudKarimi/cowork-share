import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Check, ChevronsUpDown, LayoutGrid, Plus, Ticket } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/radix";
import { useSpaces } from "@/hooks/queries";
import { cn } from "@/lib/utils";
import { SpaceAvatar } from "./SpaceAvatar";

/** Shows the active Space and switches between Spaces (or to the cross-Space overview) without losing context. */
export function SpaceSwitcher({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { spaceId } = useParams({ strict: false });
  const { data: spaces = [] } = useSpaces();
  const active = spaces.find((s) => s.id === spaceId);
  const live = spaces.filter((s) => !s.archived_at);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="space-switcher"
        className={cn(
          "flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border bg-card p-2 text-start transition outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50",
          compact && "max-w-[11rem] border-transparent bg-transparent p-1",
          className,
        )}
        aria-label={t("spaces.switch")}
      >
        {active ? (
          <SpaceAvatar space={active} className={compact ? "size-7 text-base" : undefined} />
        ) : (
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl bg-muted", compact && "size-7")}>
            <LayoutGrid className="size-4 text-muted-foreground" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold" dir={active ? "auto" : undefined}>
            <bdi>{active ? active.name : t("spaces.allSpaces")}</bdi>
          </span>
          {!compact && (
            <span className="block truncate text-xs text-muted-foreground">
              {active ? t(`roles.${active.role}`) : t("spaces.countLabel", { count: live.length })}
            </span>
          )}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuItem onSelect={() => navigate({ to: "/" })}>
          <LayoutGrid /> {t("spaces.allSpaces")}
          {!active && <Check className="ms-auto !text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("spaces.mySpaces")}</DropdownMenuLabel>
        <div className="max-h-72 overflow-y-auto">
          {live.map((s) => (
            <DropdownMenuItem
              key={s.id}
              onSelect={() => navigate({ to: "/spaces/$spaceId/dashboard", params: { spaceId: s.id } })}
              data-testid={`switch-to-${s.id}`}
            >
              <SpaceAvatar space={s} className="size-7 text-base" />
              <span className="min-w-0 flex-1">
                <bdi dir="auto" className="block truncate text-foreground">
                  {s.name}
                </bdi>
                <span className="block text-xs text-muted-foreground">{t("spaces.openCount", { count: s.open_requests })}</span>
              </span>
              {s.id === active?.id && <Check className="!text-primary" />}
            </DropdownMenuItem>
          ))}
          {live.length === 0 && <p className="px-2.5 py-2 text-sm text-muted-foreground">{t("spaces.noneYet")}</p>}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/spaces/new">
            <Plus /> {t("spaces.create")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/join">
            <Ticket /> {t("spaces.joinWithCode")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/spaces">
            <LayoutGrid /> {t("spaces.manage")}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
