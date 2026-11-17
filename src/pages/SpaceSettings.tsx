import { useNavigate, useParams } from "@tanstack/react-router";
import { Archive, ArchiveRestore, LogOut, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { PageHeader } from "@/components/requests/bits";
import { ConfirmAction } from "@/components/spaces/ConfirmAction";
import { SpaceForm } from "@/components/spaces/SpaceForm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/radix";
import {
  useArchiveSpace,
  useDeleteSpace,
  useLeaveSpace,
  useSetSpaceLevel,
  useSpace,
  useSpaceLevels,
  useUpdateSpace,
} from "@/hooks/queries";
import { can } from "@/lib/permissions";
import type { SpaceNotificationLevel } from "@/types";

export function SpaceSettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { spaceId } = useParams({ from: "/_app/spaces/$spaceId/settings" });
  const { data } = useSpace(spaceId);
  const { data: levels = {} } = useSpaceLevels();
  const setLevel = useSetSpaceLevel();
  const update = useUpdateSpace(spaceId);
  const archive = useArchiveSpace(spaceId);
  const del = useDeleteSpace();
  const leave = useLeaveSpace();
  const [confirm, setConfirm] = useState<null | "leave" | "delete">(null);
  const [deleteText, setDeleteText] = useState("");
  if (!data) return null;
  const { space, role } = data;
  const canEdit = can(role, "space.update") && !space.archived_at;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("spaceSettings.title")} description={t("spaceSettings.description", { space: space.name })} />

      <Card>
        <CardHeader>
          <CardTitle>{t("spaceSettings.myNotifications")}</CardTitle>
          <CardDescription>{t("spaceSettings.myNotificationsBody")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Select value={levels[spaceId] ?? "all"} onValueChange={(v) => setLevel.mutate({ spaceId, level: v as SpaceNotificationLevel })}>
            <SelectTrigger className="sm:w-72" aria-label={t("settings.levelFor", { space: space.name })} data-testid="space-level">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["all", "important", "muted"] as const).map((l) => (
                <SelectItem key={l} value={l}>
                  {t(`settings.level.${l}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {can(role, "space.update") ? (
        <section aria-labelledby="space-details">
          <h2 id="space-details" className="mb-3 text-lg font-semibold">
            {t("spaceSettings.details")}
          </h2>
          <SpaceForm
            key={JSON.stringify(space)}
            initial={{
              name: space.name,
              description: space.description,
              type: space.type,
              emoji: space.emoji,
              color: space.color,
              cover_url: space.cover_url,
              language: space.language,
              currency: space.currency,
              location: space.location,
              visibility: space.visibility,
              join_policy: space.join_policy,
            }}
            readOnly={!canEdit}
            submitLabel={t("common.save")}
            pending={update.isPending}
            onSubmit={(v) => update.mutate(v)}
          />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">{t("spaceSettings.membersCantEdit")}</p>
      )}

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle>{t("spaceSettings.danger")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {role !== "owner" && (
            <DangerRow title={t("spaceSettings.leave")} body={t("spaceSettings.leaveBody")}>
              <Button variant="outline" onClick={() => setConfirm("leave")} data-testid="leave-space">
                <LogOut /> {t("spaceSettings.leave")}
              </Button>
            </DangerRow>
          )}
          {role === "owner" && <p className="text-sm text-muted-foreground">{t("spaceSettings.ownerCantLeave")}</p>}
          {can(role, "space.archive") && (
            <DangerRow
              title={space.archived_at ? t("spaceSettings.unarchive") : t("spaceSettings.archive")}
              body={t("spaceSettings.archiveBody")}
            >
              <Button
                variant="outline"
                disabled={archive.isPending}
                onClick={() =>
                  archive.mutate(!space.archived_at, {
                    onSuccess: () => toast.success(t(space.archived_at ? "spaceSettings.unarchived" : "spaceSettings.archived")),
                  })
                }
              >
                {space.archived_at ? <ArchiveRestore /> : <Archive />}{" "}
                {space.archived_at ? t("spaceSettings.unarchive") : t("spaceSettings.archive")}
              </Button>
            </DangerRow>
          )}
          {can(role, "space.delete") && (
            <DangerRow title={t("spaceSettings.delete")} body={t("spaceSettings.deleteBody")}>
              <Button variant="destructive" onClick={() => setConfirm("delete")}>
                <Trash2 /> {t("spaceSettings.delete")}
              </Button>
            </DangerRow>
          )}
        </CardContent>
      </Card>

      <ConfirmAction
        open={confirm === "leave"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t("spaceSettings.leaveTitle", { space: space.name })}
        description={t("spaceSettings.leaveConfirm")}
        confirmLabel={t("spaceSettings.leave")}
        pending={leave.isPending}
        onConfirm={() =>
          leave.mutate(spaceId, {
            onSuccess: () => {
              toast(t("spaceSettings.left", { space: space.name }));
              void navigate({ to: "/spaces" });
            },
          })
        }
      />
      <ConfirmAction
        open={confirm === "delete"}
        onOpenChange={(o) => {
          if (!o) {
            setConfirm(null);
            setDeleteText("");
          }
        }}
        title={t("spaceSettings.deleteTitle", { space: space.name })}
        description={t("spaceSettings.deleteConfirm")}
        confirmLabel={t("spaceSettings.delete")}
        pending={del.isPending}
        disabled={deleteText.trim() !== space.name}
        onConfirm={() =>
          del.mutate(spaceId, {
            onSuccess: () => {
              toast(t("spaceSettings.deleted", { space: space.name }));
              void navigate({ to: "/spaces" });
            },
          })
        }
      >
        <div className="space-y-2">
          <Label htmlFor="delete-confirm">{t("spaceSettings.typeName", { space: space.name })}</Label>
          <Input id="delete-confirm" dir="auto" value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoComplete="off" />
        </div>
      </ConfirmAction>
    </div>
  );
}

function DangerRow({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="max-w-md">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{body}</p>
      </div>
      {children}
    </div>
  );
}
