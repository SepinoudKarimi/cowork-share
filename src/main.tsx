import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { Compass } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/requests/bits";
import { SessionProvider } from "@/context/session";
import { DashboardPage } from "@/pages/Dashboard";
import { ExplorePage } from "@/pages/Explore";
import { CreateRequestPage } from "@/pages/CreateRequest";
import { RequestDetailsPage } from "@/pages/RequestDetails";
import { MyActivityPage } from "@/pages/MyActivity";
import { NotificationsPage } from "@/pages/Notifications";
import { ProfilePage } from "@/pages/Profile";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: true } },
});

function NotFound() {
  return (
    <EmptyState
      icon={<Compass />}
      title="Page not found"
      description="That page doesn't exist."
      action={
        <Button asChild>
          <Link to="/">Go home</Link>
        </Button>
      }
    />
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SessionProvider>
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
        </SessionProvider>
        <Toaster position="top-center" richColors closeButton toastOptions={{ className: "!rounded-2xl" }} />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
