import { createFileRoute } from "@tanstack/react-router";
import { allRequestsQuery, notificationsQuery } from "@/hooks/queries";
import { GlobalDashboardPage } from "@/pages/GlobalDashboard";

export const Route = createFileRoute("/_app/")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([queryClient.ensureQueryData(allRequestsQuery), queryClient.ensureQueryData(notificationsQuery)]),
  component: GlobalDashboardPage,
});
