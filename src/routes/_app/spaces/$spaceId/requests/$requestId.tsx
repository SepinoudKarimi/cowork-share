import { createFileRoute, notFound } from "@tanstack/react-router";
import { requestQuery } from "@/hooks/queries";
import { RequestDetailsPage } from "@/pages/RequestDetails";

export const Route = createFileRoute("/_app/spaces/$spaceId/requests/$requestId")({
  loader: async ({ context: { queryClient }, params }) => {
    const r = await queryClient.ensureQueryData(requestQuery(params.requestId));
    // A request id under the wrong Space in the URL is treated as not found (no cross-Space mix-ups).
    if (r.space_id !== params.spaceId) throw notFound();
    return r;
  },
  component: RequestDetailsPage,
});
