import { BellRing, Building2, Check, Languages, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api } from "@/api";
import { LanguageOptions } from "@/components/LanguageSwitcher";
import { MemberAvatar, PageHeader } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Skeleton, Textarea } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/radix";
import { useSession } from "@/context/session";
import { useMembers, usePrefs, useUpdatePrefs, useUpdateProfile } from "@/hooks/queries";
import { browserChannel } from "@/lib/push";
import { cn } from "@/lib/utils";
import type { NotificationPrefs } from "@/types";

const COLORS = ["#10b981", "#0ea5e9", "#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#eab308", "#14b8a6", "#64748b"];

const PREF_KEYS: Exclude<keyof NotificationPrefs, "browser_push">[] = [
  "new_requests",
  "joins",
  "matched",
  "purchases",
  "cancellations",
  "deadlines",
  "messages",
];

export function ProfilePage() {
  const { t } = useTranslation();
  const { user, space } = useSession();
  const { data: members } = useMembers();
  const update = useUpdateProfile();
  const [form, setForm] = useState({ full_name: user.full_name, title: user.title, bio: user.bio, avatar_color: user.avatar_color });
  const dirty =
    form.full_name !== user.full_name || form.title !== user.title || form.bio !== user.bio || form.avatar_color !== user.avatar_color;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("profile.title")} description={t("profile.description")} />

      <Card>
        <CardHeader>
          <CardTitle>{t("profile.personal")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              update.mutate(form);
            }}
          >
            <div className="flex items-center gap-4">
              <MemberAvatar profile={form} className="size-16 text-xl" />
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, avatar_color: c }))}
                    className={cn(
                      "grid size-7 cursor-pointer place-items-center rounded-full transition hover:scale-110",
                      form.avatar_color === c && "ring-2 ring-offset-2 ring-offset-card",
                    )}
                    style={{ backgroundColor: c, ["--tw-ring-color" as string]: c }}
                    aria-label={t("profile.avatarColor", { color: c })}
                    aria-pressed={form.avatar_color === c}
                  >
                    {form.avatar_color === c && <Check className="size-4 text-white" />}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="fn">{t("profile.fullName")}</Label>
                <Input
                  id="fn"
                  dir="auto"
                  value={form.full_name}
                  onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                  maxLength={60}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="title">{t("profile.whatYouDo")}</Label>
                <Input
                  id="title"
                  dir="auto"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  maxLength={60}
                  placeholder={t("profile.whatYouDoPlaceholder")}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bio">{t("profile.about")}</Label>
              <Textarea
                id="bio"
                dir="auto"
                value={form.bio}
                onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
                maxLength={200}
                placeholder={t("profile.aboutPlaceholder")}
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={!dirty || update.isPending || !form.full_name.trim()}>
                {update.isPending && <Loader2 className="animate-spin" />} {t("common.save")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Languages className="size-4 text-primary" /> {t("profile.language")}
          </CardTitle>
          <CardDescription>{t("profile.languageBody")}</CardDescription>
        </CardHeader>
        <CardContent>
          <LanguageOptions />
        </CardContent>
      </Card>

      <NotificationPrefsCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="size-4 text-primary" /> {space.name}
          </CardTitle>
          <CardDescription>
            {t("profile.spaceBody", { city: space.city, members: t("common.members", { count: members?.length ?? 0 }) })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            {members?.map((m) => (
              <div key={m.id} className="flex items-center gap-2 rounded-full border bg-card py-1 ps-1 pe-3 text-sm">
                <MemberAvatar profile={m} className="size-7 text-[10px]" />
                <bdi>{m.full_name}</bdi>
                {m.id === user.id && <span className="text-xs text-muted-foreground">{t("profile.youTag")}</span>}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {api.kind === "demo" && (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>{t("profile.demoTitle")}</CardTitle>
            <CardDescription>{t("profile.demoBody")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              onClick={async () => {
                await api.resetDemo?.();
                window.location.assign("/");
              }}
            >
              <RefreshCw /> {t("profile.resetDemo")}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function NotificationPrefsCard() {
  const { t } = useTranslation();
  const { data: prefs, isPending } = usePrefs();
  const update = useUpdatePrefs();
  const [perm, setPerm] = useState(browserChannel.permission());

  const toggleBrowser = async (on: boolean) => {
    if (on && perm !== "granted") {
      const ok = await browserChannel.requestPermission();
      setPerm(browserChannel.permission());
      if (!ok) {
        toast.error(t("profile.desktopBlockedToast"));
        return;
      }
    }
    update.mutate({ browser_push: on });
    if (on) toast.success(t("profile.desktopOnToast"), { description: t("profile.desktopOnBody") });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("profile.notifications")}</CardTitle>
        <CardDescription>{t("profile.notificationsBody")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        {isPending || !prefs ? (
          <Skeleton className="h-64" />
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between gap-4 rounded-2xl bg-accent/60 p-4">
              <div className="flex gap-3">
                <BellRing className="mt-0.5 size-5 shrink-0 text-primary" />
                <div>
                  <div className="text-sm font-medium">{t("profile.desktop")}</div>
                  <div className="text-xs text-muted-foreground">
                    {perm === "unsupported"
                      ? t("profile.desktopUnsupported")
                      : perm === "denied"
                        ? t("profile.desktopDenied")
                        : t("profile.desktopHint")}
                  </div>
                </div>
              </div>
              <Switch
                checked={prefs.browser_push && perm === "granted"}
                disabled={perm === "unsupported" || perm === "denied"}
                onCheckedChange={toggleBrowser}
                aria-label={t("profile.desktop")}
              />
            </div>
            {PREF_KEYS.map((key) => (
              <div key={key} className="flex items-center justify-between gap-4 rounded-xl px-1 py-3 hover:bg-muted/40">
                <div>
                  <label htmlFor={`pref-${key}`} className="cursor-pointer text-sm font-medium">
                    {t(`profile.prefs.${key}`)}
                  </label>
                  <div className="text-xs text-muted-foreground">{t(`profile.prefs.${key}Hint`)}</div>
                </div>
                <Switch
                  id={`pref-${key}`}
                  checked={prefs[key]}
                  onCheckedChange={(v) => update.mutate({ [key]: v })}
                  aria-label={t(`profile.prefs.${key}`)}
                />
              </div>
            ))}
          </>
        )}
      </CardContent>
    </Card>
  );
}
