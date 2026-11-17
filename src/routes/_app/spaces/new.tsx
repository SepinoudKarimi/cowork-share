import { createFileRoute } from "@tanstack/react-router";
import { CreateSpacePage } from "@/pages/CreateSpace";

export const Route = createFileRoute("/_app/spaces/new")({
  component: CreateSpacePage,
});
