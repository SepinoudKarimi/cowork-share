import { createFileRoute } from "@tanstack/react-router";
import { requestsQuery } from "@/hooks/queries";
import { requestSearchSchema } from "@/lib/filters";
import { ExplorePage } from "@/pages/Explore";

export const Route = createFileRoute("/_app/spaces/$spaceId/requests/")({
  validateSearch: requestSearchSchema,
  loader: ({ context: { queryClient }, params }) => queryClient.ensureQueryData(requestsQuery(params.spaceId)),
  component: ExplorePage,
});
