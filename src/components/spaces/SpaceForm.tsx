import { Check, Eye, EyeOff, ImagePlus, Loader2, ShieldCheck, Trash2, Zap } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, Input, Label, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/radix";
import { currentLanguage, LANGUAGES, SUPPORTED_LANGUAGES } from "@/i18n";
import { downscaleImage } from "@/lib/images";
import { createSpaceSchema, fieldErrors } from "@/lib/schemas";
import { CURRENCIES, SPACE_COLORS, SPACE_DESCRIPTION_MAX, SPACE_NAME_MAX, SPACE_TYPE_KEYS, SPACE_TYPES } from "@/lib/spaces";
import { cn } from "@/lib/utils";
import type { CreateSpaceInput, SpaceType } from "@/types";

export function defaultSpaceValues(): CreateSpaceInput {
  return {
    name: "",
    description: "",
    type: "household",
    emoji: SPACE_TYPES.household.emoji,
    color: SPACE_TYPES.household.color,
    cover_url: null,
    language: currentLanguage(),
    currency: currentLanguage() === "en" ? "USD" : "EUR",
    location: null,
    visibility: "private",
    join_policy: "open",
  };
}

function RadioCard({
  name,
  checked,
  onChange,
  icon,
  title,
  description,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-xl border p-3 transition has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
        checked ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-primary/40",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      <span className="mt-0.5 text-primary [&_svg]:size-5" aria-hidden>
        {icon}
      </span>
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}

/** Create / edit a Space. Validation uses the same Zod schema the backend enforces. */
export function SpaceForm({
  initial,
  submitLabel,
  pending,
  onSubmit,
  readOnly = false,
}: {
  initial: CreateSpaceInput;
  submitLabel: string;
  pending: boolean;
  onSubmit: (values: CreateSpaceInput) => void;
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [v, setV] = useState(initial);
  const [touched, setTouched] = useState(false);
  const [customLook, setCustomLook] = useState(initial.emoji !== SPACE_TYPES[initial.type].emoji);
  const up = <K extends keyof CreateSpaceInput>(k: K, value: CreateSpaceInput[K]) => setV((s) => ({ ...s, [k]: value }));

  const parsed = createSpaceSchema.safeParse(v);
  const errors = parsed.success ? {} : fieldErrors(parsed.error);
  const err = (k: string) =>
    touched &&
    errors[k] && (
      <p id={`${id}-${k}-error`} className="text-xs font-medium text-destructive" role="alert">
        {t(errors[k], { max: k === "name" ? SPACE_NAME_MAX : SPACE_DESCRIPTION_MAX })}
      </p>
    );
  const invalid = (k: string) => (touched && errors[k] ? { "aria-invalid": true as const, "aria-describedby": `${id}-${k}-error` } : {});

  const setType = (type: SpaceType) =>
    setV((s) => ({ ...s, type, ...(customLook ? {} : { emoji: SPACE_TYPES[type].emoji, color: SPACE_TYPES[type].color }) }));

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (parsed.success) onSubmit({ ...v, location: v.location?.trim() || null });
      }}
    >
      <fieldset disabled={readOnly} className="space-y-6">
        <Card className="space-y-5 p-5">
          <div className="space-y-2">
            <Label htmlFor={`${id}-name`}>{t("spaceForm.name")}</Label>
            <Input
              id={`${id}-name`}
              dir="auto"
              value={v.name}
              maxLength={SPACE_NAME_MAX}
              placeholder={t("spaceForm.namePlaceholder")}
              onChange={(e) => up("name", e.target.value)}
              {...invalid("name")}
            />
            {err("name")}
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">{t("spaceForm.type")}</legend>
            <div className="flex flex-wrap gap-2">
              {SPACE_TYPE_KEYS.map((type) => (
                <label
                  key={type}
                  className={cn(
                    "flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                    v.type === type ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/50",
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-type`}
                    value={type}
                    checked={v.type === type}
                    onChange={() => setType(type)}
                    className="sr-only"
                  />
                  <span aria-hidden>{SPACE_TYPES[type].emoji}</span> {t(`spaceTypes.${type}`)}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor={`${id}-desc`}>{t("spaceForm.description")}</Label>
            <Textarea
              id={`${id}-desc`}
              dir="auto"
              rows={2}
              value={v.description}
              maxLength={SPACE_DESCRIPTION_MAX}
              placeholder={t("spaceForm.descriptionPlaceholder")}
              onChange={(e) => up("description", e.target.value)}
              {...invalid("description")}
            />
            {err("description")}
          </div>
        </Card>

        <Card className="space-y-5 p-5">
          <h2 className="font-semibold">{t("spaceForm.look")}</h2>
          <div className="flex flex-wrap items-center gap-4">
            <span
              className="grid size-16 place-items-center rounded-2xl text-3xl"
              style={{ backgroundColor: `${v.color}22`, boxShadow: `inset 0 0 0 1px ${v.color}55` }}
              aria-hidden
            >
              {v.emoji}
            </span>
            <div className="space-y-2">
              <Label htmlFor={`${id}-emoji`}>{t("spaceForm.emoji")}</Label>
              <Input
                id={`${id}-emoji`}
                value={v.emoji}
                maxLength={8}
                className="w-20 text-center text-xl"
                onChange={(e) => {
                  setCustomLook(true);
                  up("emoji", e.target.value);
                }}
              />
            </div>
            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-medium">{t("spaceForm.color")}</legend>
              <div className="flex flex-wrap gap-2">
                {SPACE_COLORS.map((c) => (
                  <label
                    key={c}
                    className={cn(
                      "grid size-7 cursor-pointer place-items-center rounded-full transition has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                      v.color === c && "ring-2 ring-offset-2 ring-offset-card",
                    )}
                    style={{ backgroundColor: c, ["--tw-ring-color" as string]: c }}
                  >
                    <input
                      type="radio"
                      name={`${id}-color`}
                      value={c}
                      checked={v.color === c}
                      onChange={() => {
                        setCustomLook(true);
                        up("color", c);
                      }}
                      className="sr-only"
                      aria-label={t("profile.avatarColor", { color: c })}
                    />
                    {v.color === c && <Check className="size-4 text-white" aria-hidden />}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) up("cover_url", await downscaleImage(file, 1200).catch(() => null));
                e.target.value = "";
              }}
            />
            {v.cover_url ? (
              <div className="relative">
                <img src={v.cover_url} alt="" className="h-28 w-full rounded-xl object-cover" />
                <Button type="button" variant="outline" size="sm" className="absolute end-2 top-2" onClick={() => up("cover_url", null)}>
                  <Trash2 /> {t("spaceForm.removeCover")}
                </Button>
              </div>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <ImagePlus /> {t("spaceForm.addCover")}
              </Button>
            )}
            {err("cover_url")}
          </div>
        </Card>

        <Card className="grid gap-4 p-5 sm:grid-cols-3">
          <div className="space-y-2">
            <Label>{t("spaceForm.language")}</Label>
            <Select value={v.language} onValueChange={(x) => up("language", x)}>
              <SelectTrigger aria-label={t("spaceForm.language")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SUPPORTED_LANGUAGES.map((l) => (
                  <SelectItem key={l} value={l}>
                    {LANGUAGES[l].native}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("spaceForm.languageHint")}</p>
          </div>
          <div className="space-y-2">
            <Label>{t("spaceForm.currency")}</Label>
            <Select value={v.currency} onValueChange={(x) => up("currency", x)}>
              <SelectTrigger aria-label={t("spaceForm.currency")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-loc`}>{t("spaceForm.location")}</Label>
            <Input
              id={`${id}-loc`}
              dir="auto"
              value={v.location ?? ""}
              maxLength={80}
              placeholder={t("spaceForm.locationPlaceholder")}
              onChange={(e) => up("location", e.target.value)}
            />
          </div>
        </Card>

        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{t("spaceForm.privacy")}</h2>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">{t("spaceForm.visibility")}</legend>
            <RadioCard
              name={`${id}-vis`}
              checked={v.visibility === "private"}
              onChange={() => up("visibility", "private")}
              icon={<EyeOff />}
              title={t("spaceForm.private")}
              description={t("spaceForm.privateHint")}
            />
            <RadioCard
              name={`${id}-vis`}
              checked={v.visibility === "discoverable"}
              onChange={() => up("visibility", "discoverable")}
              icon={<Eye />}
              title={t("spaceForm.discoverable")}
              description={t("spaceForm.discoverableHint")}
            />
          </fieldset>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-medium">{t("spaceForm.joining")}</legend>
            <RadioCard
              name={`${id}-join`}
              checked={v.join_policy === "open"}
              onChange={() => up("join_policy", "open")}
              icon={<Zap />}
              title={t("spaceForm.joinOpen")}
              description={t("spaceForm.joinOpenHint")}
            />
            <RadioCard
              name={`${id}-join`}
              checked={v.join_policy === "approval"}
              onChange={() => up("join_policy", "approval")}
              icon={<ShieldCheck />}
              title={t("spaceForm.joinApproval")}
              description={t("spaceForm.joinApprovalHint")}
            />
          </fieldset>
        </Card>
      </fieldset>

      {!readOnly && (
        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={pending} data-testid="space-submit">
            {pending && <Loader2 className="animate-spin" />} {submitLabel}
          </Button>
        </div>
      )}
    </form>
  );
}
