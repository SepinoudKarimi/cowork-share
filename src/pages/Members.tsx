import { useNavigate, useParams } from "@tanstack/react-router";
import { Check, Copy, Crown, Link2, Loader2, MoreHorizontal, Plus, ShieldCheck, Star, Trash2, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { MemberAvatar, PageHeader } from "@/components/requests/bits";
import { ConfirmAction } from "@/components/spaces/ConfirmAction";
import { InviteDialog } from "@/components/spaces/InviteDialog";
import { Button } from "@/components/ui/button";
import { Card, Label } from "@/components/ui/primitives";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/radix";
import {
  useCreateInvite,
  useDecideJoinRequest,
  useRemoveMember,
  useRevokeInvite,
  useSession,
  useSetMemberRole,
  useSpace,
  useTransferOwnership,
} from "@/hooks/queries";
import { formatDeadline, formatNumber, timeAgo } from "@/i18n/format";
import { inviteLink, inviteStatus } from "@/lib/invites";
import { can, canChangeRole, canRemoveMember, ROLE_RANK } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import type { MemberView, SpaceInvite, SpaceRole } from "@/types";

/** Light-weight trust signal: completed shares, with a badge for reliable members. */
function trustLevel(m: MemberView) {
  const n = m.stats.completed_shares;
  return n >= 5 ? "trusted" : n >= 1 ? "active" : "new";
}

export function MembersPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const { spaceId } = useParams({ from: "/_app/spaces/$spaceId/members" });
  const { data } = useSpace(spaceId);
  const [inviteOpen, setInviteOpen] = useState(false);
  if (!data) return null;
  const { role, members, join_requests, invites, space } = data;
  const archived = !!space.archived_at;
  const sorted = [...members].sort(
    (a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || a.profile.full_name.localeCompare(b.profile.full_name),
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title={t("members.title")}
        description={t("members.description", { count: members.length, space: space.name })}
        actions={
          !archived && (
            <Button onClick={() => setInviteOpen(true)}>
              <UserPlus /> {t("invites.invite")}
            </Button>
          )
        }
      />

      {can(role, "members.approve") && join_requests.length > 0 && (
        <section aria-labelledby="jr-title">
          <h2 id="jr-title" className="mb-3 text-lg font-semibold">
            {t("members.joinRequests", { count: join_requests.length })}
          </h2>
          <Card className="divide-y">
            {join_requests.map((j) => (
              <JoinRequestRow key={j.id} id={j.id} name={j.profile.full_name} profile={j.profile} at={j.created_at} />
            ))}
          </Card>
        </section>
      )}

      <section aria-labelledby="members-title">
        <h2 id="members-title" className="sr-only">
          {t("nav.members")}
        </h2>
        <Card className="divide-y" data-testid="member-list">
          {sorted.map((m) => (
            <MemberRow key={m.user_id} m={m} myRole={role} isSelf={m.user_id === user.id} spaceId={spaceId} archived={archived} />
          ))}
        </Card>
      </section>

      {can(role, "invites.manage") && <InvitesPanel spaceId={spaceId} invites={invites} archived={archived} />}

      <InviteDialog spaceId={spaceId} open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  );
}

function JoinRequestRow({ id, name, profile, at }: { id: string; name: string; profile: MemberView["profile"]; at: string }) {
  const { t } = useTranslation();
  const decide = useDecideJoinRequest();
  return (
    <div className="flex flex-wrap items-center gap-3 p-4" data-testid={`join-request-${profile.id}`}>
      <MemberAvatar profile={profile} className="size-10 text-xs" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          <bdi>{name}</bdi>
        </p>
        <p className="text-xs text-muted-foreground">{t("members.askedAgo", { time: timeAgo(at) })}</p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id, approve: false })}>
          <X /> {t("members.reject")}
        </Button>
        <Button
          size="sm"
          disabled={decide.isPending}
          onClick={() => decide.mutate({ id, approve: true }, { onSuccess: () => toast.success(t("members.approved", { name })) })}
        >
          <Check /> {t("members.approve")}
        </Button>
      </div>
    </div>
  );
}

function MemberRow({
  m,
  myRole,
  isSelf,
  spaceId,
  archived,
}: {
  m: MemberView;
  myRole: SpaceRole;
  isSelf: boolean;
  spaceId: string;
  archived: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setRole = useSetMemberRole(spaceId);
  const remove = useRemoveMember(spaceId);
  const transfer = useTransferOwnership(spaceId);
  const [confirm, setConfirm] = useState<null | "remove" | "transfer">(null);
  const trust = trustLevel(m);
  const canRemove = !archived && canRemoveMember(myRole, m.role, isSelf);
  const nextRole = m.role === "admin" ? "member" : "admin";
  const canRole = !archived && m.role !== "owner" && canChangeRole(myRole, m.role, nextRole, isSelf);
  const canTransfer = !archived && myRole === "owner" && !isSelf;
  const hasMenu = canRemove || canRole || canTransfer;

  return (
    <div className="flex items-center gap-3 p-4" data-testid={`member-${m.user_id}`}>
      <MemberAvatar profile={m.profile} className="size-10 text-xs" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5 font-medium">
          <bdi>{isSelf ? t("members.you", { name: m.profile.full_name }) : m.profile.full_name}</bdi>
          {trust === "trusted" && (
            <span className="flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              <Star className="size-3 fill-current" aria-hidden /> {t("members.trusted")}
            </span>
          )}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("members.stats", { completed: formatNumber(m.stats.completed_shares), active: formatNumber(m.stats.active_shares) })} ·{" "}
          {t("members.joined", { date: formatDeadline(m.joined_at) })}
        </p>
      </div>
      <RoleBadge role={m.role} />
      {hasMenu && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t("members.actionsFor", { name: m.profile.full_name })}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>
              <bdi>{m.profile.full_name}</bdi>
            </DropdownMenuLabel>
            {canRole && (
              <DropdownMenuItem onSelect={() => setRole.mutate({ userId: m.user_id, role: nextRole })}>
                <ShieldCheck /> {nextRole === "admin" ? t("members.makeAdmin") : t("members.makeMember")}
              </DropdownMenuItem>
            )}
            {canTransfer && (
              <DropdownMenuItem onSelect={() => setConfirm("transfer")}>
                <Crown /> {t("members.transfer")}
              </DropdownMenuItem>
            )}
            {canRemove && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setConfirm("remove")}>
                  <Trash2 /> {t("members.remove")}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <ConfirmAction
        open={confirm === "remove"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t("members.removeTitle", { name: m.profile.full_name })}
        description={t("members.removeBody")}
        confirmLabel={t("members.remove")}
        pending={remove.isPending}
        onConfirm={() => remove.mutate(m.user_id, { onSuccess: () => setConfirm(null) })}
      />
      <ConfirmAction
        open={confirm === "transfer"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t("members.transferTitle", { name: m.profile.full_name })}
        description={t("members.transferBody")}
        confirmLabel={t("members.transfer")}
        pending={transfer.isPending}
        onConfirm={() =>
          transfer.mutate(m.user_id, {
            onSuccess: () => {
              setConfirm(null);
              void navigate({ to: "/spaces/$spaceId/members", params: { spaceId } });
            },
          })
        }
      />
    </div>
  );
}

export function RoleBadge({ role }: { role: SpaceRole }) {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
        role === "owner" && "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
        role === "admin" && "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
        role === "member" && "bg-muted text-muted-foreground",
      )}
    >
      {t(`roles.${role}`)}
    </span>
  );
}

function InvitesPanel({ spaceId, invites, archived }: { spaceId: string; invites: SpaceInvite[]; archived: boolean }) {
  const { t } = useTranslation();
  const create = useCreateInvite(spaceId);
  const revoke = useRevokeInvite();
  const [expires, setExpires] = useState("never");
  const [maxUses, setMaxUses] = useState("unlimited");
  const sorted = [...invites].sort(
    (a, b) => Number(inviteStatus(a) !== "active") - Number(inviteStatus(b) !== "active") || b.created_at.localeCompare(a.created_at),
  );

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t(key));
    } catch {
      /* clipboard unavailable: the code stays visible on screen */
    }
  };

  return (
    <section aria-labelledby="invites-title">
      <h2 id="invites-title" className="mb-1 text-lg font-semibold">
        {t("invites.manageTitle")}
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">{t("invites.manageBody")}</p>
      {!archived && (
        <Card className="mb-3 flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1.5">
            <Label id="inv-expiry">{t("invites.expires")}</Label>
            <Select value={expires} onValueChange={setExpires}>
              <SelectTrigger className="w-40" aria-labelledby="inv-expiry">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">{t("invites.never")}</SelectItem>
                {["1", "7", "30"].map((d) => (
                  <SelectItem key={d} value={d}>
                    {t("invites.inDays", { count: Number(d) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label id="inv-uses">{t("invites.maxUses")}</Label>
            <Select value={maxUses} onValueChange={setMaxUses}>
              <SelectTrigger className="w-40" aria-labelledby="inv-uses">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unlimited">{t("invites.unlimited")}</SelectItem>
                {["1", "5", "20"].map((n) => (
                  <SelectItem key={n} value={n}>
                    {t("invites.uses", { count: Number(n) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            disabled={create.isPending}
            data-testid="create-invite"
            onClick={() =>
              create.mutate({
                expiresInDays: expires === "never" ? null : Number(expires),
                maxUses: maxUses === "unlimited" ? null : Number(maxUses),
              })
            }
          >
            {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />} {t("invites.create")}
          </Button>
        </Card>
      )}
      <Card className="divide-y" data-testid="invite-list">
        {sorted.map((inv) => {
          const status = inviteStatus(inv);
          const active = status === "active";
          return (
            <div key={inv.id} className={cn("flex flex-wrap items-center gap-3 p-4", !active && "opacity-60")}>
              <code className="font-mono text-sm font-semibold" dir="ltr">
                {inv.code}
              </code>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs",
                  active ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "bg-muted",
                )}
              >
                {t(`invites.status.${status}`)}
              </span>
              <span className="flex-1 text-xs text-muted-foreground">
                {t("invites.usage", { uses: formatNumber(inv.uses), max: inv.max_uses == null ? "∞" : formatNumber(inv.max_uses) })}
                {inv.expires_at && <> · {t("invites.expiresOn", { date: formatDeadline(inv.expires_at) })}</>}
              </span>
              {active && (
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("invites.copyCode")}
                    onClick={() => void copy(inv.code, "invites.codeCopied")}
                  >
                    <Copy />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("invites.copyLink")}
                    onClick={() => void copy(inviteLink(inv.code), "invites.linkCopied")}
                  >
                    <Link2 />
                  </Button>
                  {!archived && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(inv.id)}
                    >
                      {t("invites.revoke")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {sorted.length === 0 && <p className="p-4 text-sm text-muted-foreground">{t("invites.none")}</p>}
      </Card>
    </section>
  );
}
