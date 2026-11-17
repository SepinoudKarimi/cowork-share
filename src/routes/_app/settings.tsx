import { createFileRoute } from "@tanstack/react-router";
import { prefsQuery, spaceLevelsQuery } from "@/hooks/queries";
import { SettingsPage } from "@/pages/Settings";

export const Route = createFileRoute("/_app/settings")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([queryClient.ensureQueryData(prefsQuery), queryClient.ensureQueryData(spaceLevelsQuery)]),
  component: SettingsPage,
});
