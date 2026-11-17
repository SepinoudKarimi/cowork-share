import { createFileRoute, redirect } from "@tanstack/react-router";
import { requestQuery } from "@/hooks/queries";

/** Old links (/requests/:id) → the request inside its Space. */
export const Route = createFileRoute("/_app/requests/$requestId")({
  loader: async ({ context: { queryClient }, params }) => {
    const r = await queryClient.ensureQueryData(requestQuery(params.requestId));
    throw redirect({ to: "/spaces/$spaceId/requests/$requestId", params: { spaceId: r.space_id, requestId: r.id }, replace: true });
  },
});
