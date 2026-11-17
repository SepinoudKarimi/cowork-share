import { createFileRoute } from "@tanstack/react-router";
import { QuickCreatePage } from "@/pages/QuickCreate";

/** Mobile "+" when no Space is active: step 1 of creating a request is choosing the Space. */
export const Route = createFileRoute("/_app/new")({
  component: QuickCreatePage,
});
