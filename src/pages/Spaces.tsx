import { Link, useNavigate } from "@tanstack/react-router";
import { Archive, Compass, Loader2, MapPin, Plus, Ticket, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { EmptyState, PageHeader } from "@/components/requests/bits";
import { SpaceAvatar } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card, Input, Label } from "@/components/ui/primitives";
import { useDiscover, useRequestToJoin, useSpaces } from "@/hooks/queries";
import { parseInviteInput } from "@/lib/invites";
import type { SpacePreview } from "@/types";

export function SpacesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: spaces = [] } = useSpaces();
  const { data: discover = [] } = useDiscover();
  const [code, setCode] = useState("");
  const live = spaces.filter((s) => !s.archived_at);
  const archived = spaces.filter((s) => s.archived_at);

  return (
    <div className="space-y-10">
      <PageHeader
        title={t("spaces.title")}
        description={t("spaces.description")}
        actions={
          <Button asChild>
            <Link to="/spaces/new">
              <Plus /> {t("spaces.create")}
            </Link>
          </Button>
        }
      />

      <section aria-labelledby="my-spaces">
        <h2 id="my-spaces" className="mb-4 text-lg font-semibold">
          {t("spaces.mySpaces")}
        </h2>
        {live.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((s) => (
              <li key={s.id}>
                <Link
                  to="/spaces/$spaceId/dashboard"
                  params={{ spaceId: s.id }}
                  className="block h-full rounded-2xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  data-card
                >
                  <Card className="flex h-full gap-3 p-4 transition hover:shadow-md active:scale-[0.98]">
                    <SpaceAvatar space={s} className="size-12 shrink-0 text-2xl" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        <bdi>{s.name}</bdi>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t(`spaceTypes.${s.type}`)} · {t(`roles.${s.role}`)}
                      </p>
                      <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs">
                        <span className="text-muted-foreground">{t("common.members", { count: s.member_count })}</span>
                        <span className="font-semibold text-primary">{t("spaces.openCount", { count: s.open_requests })}</span>
                      </p>
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Users />} title={t("spaces.noneYet")} description={t("spaces.noneYetBody")} />
        )}
      </section>

      <section aria-labelledby="join-code" className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 id="join-code" className="flex items-center gap-2 font-semibold">
            <Ticket className="size-5 text-primary" aria-hidden /> {t("spaces.joinWithCode")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("join.codeHint")}</p>
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseInviteInput(code);
              if (parsed) void navigate({ to: "/join/$code", params: { code: parsed } });
            }}
          >
            <Label htmlFor="space-code" className="sr-only">
              {t("join.codeLabel")}
            </Label>
            <Input
              id="space-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="BERLIN-X7K9-M2QD"
              dir="ltr"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="font-mono uppercase"
            />
            <Button type="submit" disabled={!code.trim()}>
              {t("join.continue")}
            </Button>
          </form>
        </Card>
        <Card className="flex flex-col justify-between gap-4 overflow-hidden bg-gradient-to-br from-emerald-50 via-teal-50 to-background p-5 dark:from-emerald-950/40 dark:via-teal-950/30">
          <div>
            <h2 className="font-semibold">{t("spaces.startOwn")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("spaces.startOwnBody")}</p>
          </div>
          <Button asChild className="self-start">
            <Link to="/spaces/new">
              <Plus /> {t("spaces.create")}
            </Link>
          </Button>
        </Card>
      </section>

      <section aria-labelledby="discover">
        <h2 id="discover" className="mb-1 flex items-center gap-2 text-lg font-semibold">
          <Compass className="size-5 text-primary" aria-hidden /> {t("spaces.discover")}
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">{t("spaces.discoverBody")}</p>
        {discover.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {discover.map((s) => (
              <li key={s.id}>
                <DiscoverCard space={s} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("spaces.discoverEmpty")}</p>
        )}
      </section>

      {archived.length > 0 && (
        <section aria-labelledby="archived">
          <h2 id="archived" className="mb-3 flex items-center gap-2 text-lg font-semibold">
            <Archive className="size-5 text-muted-foreground" aria-hidden /> {t("spaces.archived")}
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {archived.map((s) => (
              <li key={s.id}>
                <Link
                  to="/spaces/$spaceId/dashboard"
                  params={{ spaceId: s.id }}
                  className="flex items-center gap-3 rounded-xl border p-3 opacity-75 hover:opacity-100"
                >
                  <SpaceAvatar space={s} className="size-8" />
                  <bdi dir="auto" className="truncate">
                    {s.name}
                  </bdi>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function DiscoverCard({ space: s }: { space: SpacePreview }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const join = useRequestToJoin();
  return (
    <Card className="flex h-full flex-col gap-3 p-4" data-testid={`discover-${s.id}`}>
      <div className="flex gap-3">
        <SpaceAvatar space={s} className="size-11 text-xl" />
        <div className="min-w-0">
          <p className="truncate font-semibold">
            <bdi>{s.name}</bdi>
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{t(`spaceTypes.${s.type}`)}</span>
            <span>· {t("common.members", { count: s.member_count })}</span>
            {s.location && (
              <span className="flex items-center gap-0.5">
                · <MapPin className="size-3" aria-hidden /> <bdi>{s.location}</bdi>
              </span>
            )}
          </p>
        </div>
      </div>
      {s.description && (
        <p className="line-clamp-2 text-sm text-muted-foreground" dir="auto">
          {s.description}
        </p>
      )}
      <div className="mt-auto flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {s.join_policy === "approval" ? t("join.needsApproval") : t("join.openToJoin")}
        </span>
        {s.pending_request ? (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            {t("join.pending")}
          </span>
        ) : (
          <Button
            size="sm"
            disabled={join.isPending}
            onClick={() =>
              join.mutate(s.id, {
                onSuccess: (res) => {
                  if (res.status === "pending") toast.success(t("join.requestSent", { space: s.name }));
                  else {
                    toast.success(t("join.welcome", { space: s.name }));
                    void navigate({ to: "/spaces/$spaceId/dashboard", params: { spaceId: res.space_id } });
                  }
                },
              })
            }
          >
            {join.isPending && <Loader2 className="animate-spin" />}
            {s.join_policy === "approval" ? t("join.askToJoin") : t("join.joinNow")}
          </Button>
        )}
      </div>
    </Card>
  );
}
