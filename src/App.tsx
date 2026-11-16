import { Link, Route, Routes } from "react-router-dom";
import { DirectionProvider } from "@radix-ui/react-direction";
import { Compass } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/requests/bits";
import { Button } from "@/components/ui/button";
import { SessionProvider } from "@/context/session";
import { directionOf } from "@/i18n";
import { CreateRequestPage } from "@/pages/CreateRequest";
import { DashboardPage } from "@/pages/Dashboard";
import { ExplorePage } from "@/pages/Explore";
import { MyActivityPage } from "@/pages/MyActivity";
import { NotificationsPage } from "@/pages/Notifications";
import { ProfilePage } from "@/pages/Profile";
import { RequestDetailsPage } from "@/pages/RequestDetails";

function NotFound() {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={<Compass />}
      title={t("notFound.title")}
      description={t("notFound.body")}
      action={
        <Button asChild>
          <Link to="/">{t("common.goHome")}</Link>
        </Button>
      }
    />
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="explore" element={<ExplorePage />} />
        <Route path="new" element={<CreateRequestPage />} />
        <Route path="requests/:id" element={<RequestDetailsPage />} />
        <Route path="activity" element={<MyActivityPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

/** Everything inside the router + query client. Re-renders on language change so direction flips instantly. */
export function App() {
  const { i18n } = useTranslation();
  const dir = directionOf(i18n.resolvedLanguage);
  return (
    <DirectionProvider dir={dir}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
      <Toaster position="top-center" dir={dir} richColors closeButton toastOptions={{ className: "!rounded-2xl" }} />
    </DirectionProvider>
  );
}
