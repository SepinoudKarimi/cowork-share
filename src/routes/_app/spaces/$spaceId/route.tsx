import { createFileRoute } from "@tanstack/react-router";
import { spaceQuery } from "@/hooks/queries";
import { SpaceLayout } from "@/pages/SpaceLayout";

/**
 * Every /spaces/:spaceId/* page. The loader fetches the Space with the member's role; the backend answers
 * "not found" to non-members, which the error boundary shows as "no access".
 */
export const Route = createFileRoute("/_app/spaces/$spaceId")({
  loader: ({ context: { queryClient }, params }) => queryClient.ensureQueryData(spaceQuery(params.spaceId)),
  component: SpaceLayout,
});
