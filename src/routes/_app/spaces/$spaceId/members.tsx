import { createFileRoute } from "@tanstack/react-router";
import { MembersPage } from "@/pages/Members";

export const Route = createFileRoute("/_app/spaces/$spaceId/members")({
  component: MembersPage,
});
