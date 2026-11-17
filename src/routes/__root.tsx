import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { Direction } from "radix-ui";
import { useTranslation } from "react-i18next";
import { Toaster } from "sonner";
import { PageNotFound } from "@/components/feedback";
import { directionOf } from "@/i18n";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: PageNotFound,
});

function RootLayout() {
  const { t, i18n } = useTranslation();
  const dir = directionOf(i18n.resolvedLanguage);
  return (
    <Direction.Provider dir={dir}>
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
      >
        {t("nav.skipToContent")}
      </a>
      <Outlet />
      <Toaster position="top-center" dir={dir} richColors closeButton toastOptions={{ className: "!rounded-2xl" }} />
    </Direction.Provider>
  );
}
