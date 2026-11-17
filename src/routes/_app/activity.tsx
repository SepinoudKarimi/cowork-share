import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { allRequestsQuery } from "@/hooks/queries";
import { MyActivityPage } from "@/pages/MyActivity";

export const Route = createFileRoute("/_app/activity")({
  validateSearch: z.object({
    tab: z.enum(["created", "joined", "pending", "completed", "history"]).catch("created").default("created"),
    space: z.string().optional(),
  }),
  loader: ({ context: { queryClient } }) => queryClient.ensureQueryData(allRequestsQuery),
  component: MyActivityPage,
});
