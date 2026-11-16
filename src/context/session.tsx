import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api, type Session } from "@/api";
import { currentLanguage, isSupportedLanguage, setLanguage } from "@/i18n";
import { SignInPage } from "@/pages/SignIn";

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { data, isPending, error } = useQuery({
    queryKey: ["session"],
    queryFn: () => api.getSession(),
    retry: false,
    staleTime: Infinity,
  });

  // Signed-in members carry their language on their profile: apply it on every device they use.
  const profileLocale = data?.user.locale;
  useEffect(() => {
    if (isSupportedLanguage(profileLocale) && profileLocale !== currentLanguage()) void setLanguage(profileLocale);
  }, [data?.user.id, profileLocale]);

  if (isPending) {
    return (
      <div className="grid min-h-dvh place-items-center text-muted-foreground" role="status" aria-label={t("app.loading")}>
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  }
  if (!data) return <SignInPage error={error instanceof Error ? error.message : null} />;
  return <SessionContext.Provider value={data}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside SessionProvider");
  return s;
}

/** Session if signed in, otherwise null (for UI that also renders on the sign-in screen). */
export function useOptionalSession() {
  return useContext(SessionContext);
}
