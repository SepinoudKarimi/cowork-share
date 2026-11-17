import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { activityFeedQuery, requestsQuery } from "@/hooks/queries";
import { SpaceDashboardPage } from "@/pages/SpaceDashboard";

export const Route = createFileRoute("/_app/spaces/$spaceId/dashboard")({
  validateSearch: z.object({ welcome: z.boolean().optional() }),
  loader: ({ context: { queryClient }, params }) =>
    Promise.all([
      queryClient.ensureQueryData(requestsQuery(params.spaceId)),
      queryClient.ensureQueryData(activityFeedQuery(params.spaceId)),
    ]),
  component: SpaceDashboardPage,
});
