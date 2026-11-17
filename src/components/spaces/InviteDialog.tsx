import { Check, Copy, Link2, Loader2, RefreshCw, Share2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/radix";
import { useCreateInvite, useRevokeInvite, useSpace } from "@/hooks/queries";
import { inviteLink, inviteStatus } from "@/lib/invites";
import { can } from "@/lib/permissions";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Share the Space's current invite code/link; managers can also regenerate it (old one is revoked). */
export function InviteDialog({
  spaceId,
  open,
  onOpenChange,
  welcome = false,
}: {
  spaceId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  welcome?: boolean;
}) {
  const { t } = useTranslation();
  const { data } = useSpace(spaceId);
  const create = useCreateInvite(spaceId);
  const revoke = useRevokeInvite();
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  if (!data) return null;
  const manage = can(data.role, "invites.manage");
  const invite =
    data.invites.find((i) => inviteStatus(i) === "active" && i.max_uses == null) ?? data.invites.find((i) => inviteStatus(i) === "active");
  const link = invite ? inviteLink(invite.code) : "";

  const doCopy = async (what: "code" | "link") => {
    if (!invite) return;
    if (await copy(what === "code" ? invite.code : link)) {
      setCopied(what);
      toast.success(t(what === "code" ? "invites.codeCopied" : "invites.linkCopied"));
      setTimeout(() => setCopied(null), 2000);
    }
  };

  const regenerate = async () => {
    if (invite) await revoke.mutateAsync(invite.id);
    await create.mutateAsync({ expiresInDays: null, maxUses: null });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{welcome ? t("invites.welcomeTitle", { space: data.space.name }) : t("invites.title")}</DialogTitle>
          <DialogDescription>{welcome ? t("invites.welcomeBody") : t("invites.body", { space: data.space.name })}</DialogDescription>
        </DialogHeader>
        {invite ? (
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 p-4 text-center">
              <p className="text-xs font-medium text-muted-foreground">{t("invites.code")}</p>
              <p className="mt-1 font-mono text-2xl font-bold tracking-wider" dir="ltr" data-testid="invite-code">
                {invite.code}
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="outline" onClick={() => void doCopy("code")}>
                {copied === "code" ? <Check /> : <Copy />} {t("invites.copyCode")}
              </Button>
              <Button variant="outline" onClick={() => void doCopy("link")}>
                {copied === "link" ? <Check /> : <Link2 />} {t("invites.copyLink")}
              </Button>
            </div>
            {typeof navigator !== "undefined" && "share" in navigator && (
              <Button
                className="w-full"
                onClick={() =>
                  void navigator
                    .share({
                      title: data.space.name,
                      text: t("invites.shareText", { space: data.space.name, code: invite.code }),
                      url: link,
                    })
                    .catch(() => {})
                }
              >
                <Share2 /> {t("invites.share")}
              </Button>
            )}
            {manage && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-muted-foreground"
                onClick={() => void regenerate()}
                disabled={create.isPending || revoke.isPending}
              >
                {create.isPending || revoke.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />} {t("invites.regenerate")}
              </Button>
            )}
          </div>
        ) : manage ? (
          <Button onClick={() => create.mutate({ expiresInDays: null, maxUses: null })} disabled={create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />} {t("invites.create")}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">{t("invites.askAdmin")}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
