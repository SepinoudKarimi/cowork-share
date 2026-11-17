import { BellRing, Check, Clock, Languages, Loader2, MoonStar, RefreshCw, Star, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api } from "@/api";
import { LanguageOptions } from "@/components/LanguageSwitcher";
import { CategoryTile, MemberAvatar, PageHeader } from "@/components/requests/bits";
import { SpaceAvatar } from "@/components/spaces/SpaceAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@/components/ui/radix";
import {
  useDeleteFavorite,
  useFavorites,
  usePrefs,
  useSession,
  useSetSpaceLevel,
  useSpaceLevels,
  useSpaces,
  useUpdatePrefs,
  useUpdateProfile,
} from "@/hooks/queries";
import { formatMoney, formatNumber, formatUnits } from "@/i18n/format";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/categories";
import { browserChannel } from "@/lib/push";
import { cn } from "@/lib/utils";
import type { NotificationTopic, SpaceNotificationLevel } from "@/types";

const COLORS = ["#10b981", "#0ea5e9", "#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#eab308", "#14b8a6", "#64748b"];
const TOPICS: NotificationTopic[] = ["new_requests", "joins", "matched", "purchases", "deadlines", "messages", "membership"];
const LEVELS: SpaceNotificationLevel[] = ["all", "important", "muted"];

export function SettingsPage() {
  const { t } = useTranslation();

  useEffect(() => {
    if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("settings.title")} description={t("settings.description")} />
      <ProfileCard />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Languages className="size-4 text-primary" aria-hidden /> {t("profile.language")}
          </CardTitle>
          <CardDescription>{t("settings.languageBody")}</CardDescription>
        </CardHeader>
        <CardContent>
          <LanguageOptions />
        </CardContent>
      </Card>
      <NotificationPrefsCard />
      <SpaceLevelsCard />
      <FavoritesCard />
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

function ProfileCard() {
  const { t } = useTranslation();
  const { user } = useSession();
  const update = useUpdateProfile();
  const [form, setForm] = useState({ full_name: user.full_name, title: user.title, bio: user.bio, avatar_color: user.avatar_color });
  const dirty =
    form.full_name !== user.full_name || form.title !== user.title || form.bio !== user.bio || form.avatar_color !== user.avatar_color;

  return (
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
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">{t("profile.color")}</legend>
              {COLORS.map((c) => (
                <label
                  key={c}
                  className={cn(
                    "grid size-7 cursor-pointer place-items-center rounded-full transition hover:scale-110 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                    form.avatar_color === c && "ring-2 ring-offset-2 ring-offset-card",
                  )}
                  style={{ backgroundColor: c, ["--tw-ring-color" as string]: c }}
                >
                  <input
                    type="radio"
                    name="avatar-color"
                    className="sr-only"
                    checked={form.avatar_color === c}
                    onChange={() => setForm((f) => ({ ...f, avatar_color: c }))}
                    aria-label={t("profile.avatarColor", { color: c })}
                  />
                  {form.avatar_color === c && <Check className="size-4 text-white" aria-hidden />}
                </label>
              ))}
            </fieldset>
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
  );
}

function SettingRow({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl px-1 py-3">
      <div>
        <label htmlFor={id} className="cursor-pointer text-sm font-medium">
          {label}
        </label>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function NotificationPrefsCard() {
  const { t } = useTranslation();
  const { data: prefs } = usePrefs();
  const update = useUpdatePrefs();
  const [perm, setPerm] = useState(browserChannel.permission());
  if (!prefs) return null;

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
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const hourLabel = (h: number) => new Intl.DateTimeFormat(undefined, { hour: "numeric" }).format(new Date(2000, 0, 1, h));

  return (
    <Card id="notifications" className="scroll-mt-24">
      <CardHeader>
        <CardTitle>{t("profile.notifications")}</CardTitle>
        <CardDescription>{t("settings.notificationsBody")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-accent/60 p-4">
          <div className="flex gap-3">
            <BellRing className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div>
              <div className="text-sm font-medium" id="desktop-label">
                {t("profile.desktop")}
              </div>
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
            aria-labelledby="desktop-label"
          />
        </div>

        <SettingRow id="pref-important" label={t("settings.importantOnly")} hint={t("settings.importantOnlyHint")}>
          <Switch
            id="pref-important"
            checked={prefs.important_only}
            onCheckedChange={(v) => update.mutate({ important_only: v })}
            data-testid="pref-important-only"
          />
        </SettingRow>

        <fieldset disabled={prefs.important_only} className="divide-y disabled:opacity-60">
          <legend className="mb-1 text-sm font-semibold">{t("settings.topics")}</legend>
          {TOPICS.map((key) => (
            <SettingRow key={key} id={`pref-${key}`} label={t(`settings.topic.${key}`)} hint={t(`settings.topic.${key}Hint`)}>
              <Switch
                id={`pref-${key}`}
                checked={prefs[key]}
                onCheckedChange={(v) => update.mutate({ [key]: v })}
                data-testid={`pref-${key}`}
              />
            </SettingRow>
          ))}
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold">{t("settings.followed")}</legend>
          <p className="mb-2 text-xs text-muted-foreground">{t("settings.followedHint")}</p>
          <div className="flex flex-wrap gap-2">
            {CATEGORY_KEYS.map((c) => {
              const on = prefs.followed_categories.includes(c);
              const Icon = CATEGORIES[c].icon;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    update.mutate({
                      followed_categories: on ? prefs.followed_categories.filter((x) => x !== c) : [...prefs.followed_categories, c],
                    })
                  }
                  className={cn(
                    "flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                    on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/50",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden /> {t(`category.${c}`)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label id="freq-label">{t("settings.frequency")}</Label>
            <Select value={prefs.frequency} onValueChange={(v) => update.mutate({ frequency: v as "instant" | "digest" })}>
              <SelectTrigger aria-labelledby="freq-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="instant">{t("settings.instant")}</SelectItem>
                <SelectItem value="digest">{t("settings.digest")}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("settings.frequencyHint")}</p>
          </div>
          {prefs.frequency === "digest" && (
            <div className="space-y-2">
              <Label id="digest-hour">{t("settings.digestHour")}</Label>
              <Select value={String(prefs.digest_hour)} onValueChange={(v) => update.mutate({ digest_hour: Number(v) })}>
                <SelectTrigger aria-labelledby="digest-hour">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {hours.map((h) => (
                    <SelectItem key={h} value={String(h)}>
                      {hourLabel(h)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <div className="rounded-2xl border p-4">
          <SettingRow id="quiet" label={t("settings.quietHours")} hint={t("settings.quietHoursHint")}>
            <Switch
              id="quiet"
              checked={prefs.quiet_hours.enabled}
              onCheckedChange={(v) => update.mutate({ quiet_hours: { ...prefs.quiet_hours, enabled: v } })}
            />
          </SettingRow>
          {prefs.quiet_hours.enabled && (
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <MoonStar className="mb-3 size-4 text-muted-foreground" aria-hidden />
              <div className="space-y-1.5">
                <Label htmlFor="quiet-start">{t("settings.from")}</Label>
                <Input
                  id="quiet-start"
                  type="time"
                  className="w-32"
                  value={prefs.quiet_hours.start}
                  onChange={(e) => e.target.value && update.mutate({ quiet_hours: { ...prefs.quiet_hours, start: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quiet-end">{t("settings.to")}</Label>
                <Input
                  id="quiet-end"
                  type="time"
                  className="w-32"
                  value={prefs.quiet_hours.end}
                  onChange={(e) => e.target.value && update.mutate({ quiet_hours: { ...prefs.quiet_hours, end: e.target.value } })}
                />
              </div>
              <Clock className="mb-3 size-4 text-muted-foreground" aria-hidden />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function SpaceLevelsCard() {
  const { t } = useTranslation();
  const { data: spaces = [] } = useSpaces();
  const { data: levels = {} } = useSpaceLevels();
  const setLevel = useSetSpaceLevel();
  if (!spaces.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.perSpace")}</CardTitle>
        <CardDescription>{t("settings.perSpaceBody")}</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {spaces.map((s) => (
          <div key={s.id} className="flex items-center gap-3 py-3">
            <SpaceAvatar space={s} className="size-9" />
            <bdi dir="auto" className="min-w-0 flex-1 truncate font-medium">
              {s.name}
            </bdi>
            <Select
              value={levels[s.id] ?? "all"}
              onValueChange={(v) => setLevel.mutate({ spaceId: s.id, level: v as SpaceNotificationLevel })}
            >
              <SelectTrigger className="w-40" aria-label={t("settings.levelFor", { space: s.name })} data-testid={`level-${s.id}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEVELS.map((l) => (
                  <SelectItem key={l} value={l}>
                    {t(`settings.level.${l}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function FavoritesCard() {
  const { t } = useTranslation();
  const { data: favorites = [] } = useFavorites();
  const del = useDeleteFavorite();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Star className="size-4 text-amber-500" aria-hidden /> {t("favorites.title")}
        </CardTitle>
        <CardDescription>{t("favorites.body", { count: favorites.length, formatted: formatNumber(favorites.length) })}</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {favorites.map((f) => (
          <div key={f.id} className="flex items-center gap-3 py-3">
            <CategoryTile category={f.category} className="size-9 rounded-lg" iconClass="size-4" />
            <div className="min-w-0 flex-1">
              <bdi dir="auto" className="block truncate font-medium">
                {f.item_name}
              </bdi>
              <span className="text-xs text-muted-foreground">
                {formatUnits(f.total_units, f.share_mode, f.unit_label)} · {formatMoney(f.total_price_cents)}
              </span>
            </div>
            <Button variant="ghost" size="icon" aria-label={t("favorites.remove", { item: f.item_name })} onClick={() => del.mutate(f.id)}>
              <Trash2 />
            </Button>
          </div>
        ))}
        {favorites.length === 0 && <p className="text-sm text-muted-foreground">{t("favorites.empty")}</p>}
      </CardContent>
    </Card>
  );
}
