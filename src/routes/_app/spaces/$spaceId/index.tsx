import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/spaces/$spaceId/")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/spaces/$spaceId/dashboard", params, replace: true });
  },
});
