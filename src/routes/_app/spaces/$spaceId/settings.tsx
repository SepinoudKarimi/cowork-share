import { createFileRoute } from "@tanstack/react-router";
import { spaceLevelsQuery } from "@/hooks/queries";
import { SpaceSettingsPage } from "@/pages/SpaceSettings";

export const Route = createFileRoute("/_app/spaces/$spaceId/settings")({
  loader: ({ context: { queryClient } }) => queryClient.ensureQueryData(spaceLevelsQuery),
  component: SpaceSettingsPage,
});
