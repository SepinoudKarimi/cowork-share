import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { AlertCircle, Clock, Loader2, MapPin, ShieldCheck, Ticket, Users } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api } from "@/api";
import { PageHeader } from "@/components/requests/bits";
import { SpaceAvatar } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card, Input, Label } from "@/components/ui/primitives";
import { useJoinWithCode } from "@/hooks/queries";
import { parseInviteInput } from "@/lib/invites";
import { translateError } from "@/lib/notifications";
import type { SpacePreview } from "@/types";

/**
 * Join flow: enter (or open a link with) a code → see which Space it is → confirm.
 * Invalid / expired / revoked / used-up codes and rate limiting are explained, never silent.
 */
export function JoinPage({ initialCode, autoPreview = false }: { initialCode: string; autoPreview?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const inputId = useId();
  const [code, setCode] = useState(initialCode);
  const preview = useMutation({ mutationFn: (c: string) => api.previewInvite(c) });
  const join = useJoinWithCode();

  // biome-ignore lint/correctness/useExhaustiveDependencies: preview once for codes that arrive via an invite link
  useEffect(() => {
    if (autoPreview && initialCode) preview.mutate(parseInviteInput(initialCode));
  }, []);

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInviteInput(code);
    if (parsed) preview.mutate(parsed);
  };

  const p = preview.data;
  const confirm = () =>
    join.mutate(parseInviteInput(code), {
      onSuccess: (res) => {
        if (res.status === "pending") {
          toast.success(t("join.requestSent", { space: p?.name ?? "" }));
          preview.mutate(parseInviteInput(code));
          return;
        }
        if (res.status === "joined") toast.success(t("join.welcome", { space: p?.name ?? "" }));
        void navigate({ to: "/spaces/$spaceId/dashboard", params: { spaceId: res.space_id } });
      },
    });

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title={t("join.pageTitle")} description={t("join.description")} />

      {!p && (
        <Card className="p-5">
          <form onSubmit={submitCode} className="space-y-3">
            <Label htmlFor={inputId}>{t("join.codeLabel")}</Label>
            <Input
              id={inputId}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="BERLIN-X7K9-M2QD"
              dir="ltr"
              autoFocus={!autoPreview}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="font-mono text-lg uppercase"
              aria-invalid={preview.isError}
              aria-describedby={preview.isError ? `${inputId}-error` : `${inputId}-hint`}
            />
            <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
              {t("join.codeHint")}
            </p>
            {preview.isError && (
              <p id={`${inputId}-error`} className="flex items-start gap-1.5 text-sm font-medium text-destructive" role="alert">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {translateError(preview.error, t)}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={!code.trim() || preview.isPending} data-testid="join-preview">
              {preview.isPending ? <Loader2 className="animate-spin" /> : <Ticket />} {t("join.continue")}
            </Button>
          </form>
        </Card>
      )}

      {p && <PreviewCard preview={p} onConfirm={confirm} pending={join.isPending} onBack={() => preview.reset()} />}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t("join.noCode")}{" "}
        <Link to="/spaces" className="font-medium text-primary hover:underline">
          {t("spaces.discover")}
        </Link>{" "}
        ·{" "}
        <Link to="/spaces/new" className="font-medium text-primary hover:underline">
          {t("spaces.create")}
        </Link>
      </p>
    </div>
  );
}

function PreviewCard({
  preview: p,
  onConfirm,
  pending,
  onBack,
}: {
  preview: SpacePreview;
  onConfirm: () => void;
  pending: boolean;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const status = p.invite_status ?? "active";
  const usable = status === "active";
  return (
    <Card className="overflow-hidden" data-testid="invite-preview">
      <div className="flex gap-4 p-5">
        <SpaceAvatar space={p} className="size-14 text-3xl" />
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t(`spaceTypes.${p.type}`)}</p>
          <h2 className="text-xl font-bold">
            <bdi>{p.name}</bdi>
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <Users className="size-4" aria-hidden /> {t("common.members", { count: p.member_count })}
            </span>
            {p.location && (
              <span className="flex items-center gap-1">
                <MapPin className="size-4" aria-hidden /> <bdi>{p.location}</bdi>
              </span>
            )}
          </p>
        </div>
      </div>
      {p.description && (
        <p className="border-t px-5 py-3 text-sm text-muted-foreground" dir="auto">
          {p.description}
        </p>
      )}
      <div className="space-y-3 border-t bg-muted/30 p-5">
        {p.already_member ? (
          <p className="flex items-center gap-2 text-sm font-medium text-primary" role="status">
            <ShieldCheck className="size-4" aria-hidden /> {t("join.alreadyMember")}
          </p>
        ) : p.pending_request ? (
          <p
            className="flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300"
            role="status"
            data-testid="join-pending"
          >
            <Clock className="size-4" aria-hidden /> {t("join.pendingBody")}
          </p>
        ) : !usable ? (
          <p className="flex items-center gap-2 text-sm font-medium text-destructive" role="alert" data-testid="invite-unusable">
            <AlertCircle className="size-4" aria-hidden /> {t(`join.status.${status}`)}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{p.join_policy === "approval" ? t("join.approvalHint") : t("join.openHint")}</p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onBack}>
            {t("join.otherCode")}
          </Button>
          {p.already_member ? (
            <Button asChild>
              <Link to="/spaces/$spaceId/dashboard" params={{ spaceId: p.id }}>
                {t("join.openSpace")}
              </Link>
            </Button>
          ) : (
            !p.pending_request &&
            usable && (
              <Button onClick={onConfirm} disabled={pending} data-testid="join-confirm">
                {pending && <Loader2 className="animate-spin" />}
                {p.join_policy === "approval" ? t("join.askToJoin") : t("join.joinSpace", { space: p.name })}
              </Button>
            )
          )}
        </div>
      </div>
    </Card>
  );
}
