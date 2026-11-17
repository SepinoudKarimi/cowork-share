import { createFileRoute } from "@tanstack/react-router";
import { discoverQuery } from "@/hooks/queries";
import { SpacesPage } from "@/pages/Spaces";

export const Route = createFileRoute("/_app/spaces/")({
  loader: ({ context: { queryClient } }) => queryClient.ensureQueryData(discoverQuery),
  component: SpacesPage,
});
