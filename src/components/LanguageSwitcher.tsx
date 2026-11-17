import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api, type Session } from "@/api";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/radix";
import { sessionQuery } from "@/hooks/queries";
import { currentLanguage, isSupportedLanguage, LANGUAGES, type Language, SUPPORTED_LANGUAGES, setLanguage } from "@/i18n";
import { cn } from "@/lib/utils";

/** Switch language instantly, remember it on this device and — when signed in — on the profile. */
export function useChangeLanguage() {
  const { data: session } = useQuery(sessionQuery);
  const qc = useQueryClient();
  return async (lng: Language) => {
    await setLanguage(lng);
    if (!session) return;
    qc.setQueryData<Session | null>(["session"], (s) => (s ? { ...s, user: { ...s.user, locale: lng } } : s));
    try {
      await api.updateProfile({ locale: lng });
    } catch {
      /* the device keeps the choice even if the profile can't be updated right now */
    }
  };
}

export function LanguageMenu({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const change = useChangeLanguage();
  const lng = currentLanguage();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn("h-10 gap-1.5 px-2.5", className)}
          aria-label={t("lang.change")}
          data-testid="language-menu"
        >
          <Languages className="size-5" />
          <span className="text-xs font-semibold uppercase">{lng}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuLabel>{t("lang.label")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={i18n.resolvedLanguage} onValueChange={(v) => isSupportedLanguage(v) && void change(v)}>
          {SUPPORTED_LANGUAGES.map((code) => (
            <DropdownMenuRadioItem key={code} value={code} lang={code} dir={LANGUAGES[code].dir}>
              <span aria-hidden>{LANGUAGES[code].flag}</span> {LANGUAGES[code].native}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Full-width radio list used on the profile/settings page. */
export function LanguageOptions() {
  const { t } = useTranslation();
  const change = useChangeLanguage();
  const lng = currentLanguage();
  return (
    <fieldset className="grid gap-2 sm:grid-cols-3">
      <legend className="sr-only">{t("lang.label")}</legend>
      {SUPPORTED_LANGUAGES.map((code) => {
        const active = code === lng;
        return (
          <label
            key={code}
            lang={code}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-start transition has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
              active ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-primary/40 hover:bg-muted/50",
            )}
          >
            <input type="radio" name="app-language" value={code} checked={active} onChange={() => void change(code)} className="sr-only" />
            <span className="text-xl" aria-hidden>
              {LANGUAGES[code].flag}
            </span>
            <span className="flex-1">
              <span className="block text-sm font-medium" dir={LANGUAGES[code].dir}>
                {LANGUAGES[code].native}
              </span>
              <span className="block text-xs text-muted-foreground">{t(`lang.${code}`)}</span>
            </span>
            {active && <Check className="size-4 text-primary" />}
          </label>
        );
      })}
    </fieldset>
  );
}
