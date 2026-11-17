import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { notificationsQuery } from "@/hooks/queries";
import { NotificationsPage } from "@/pages/Notifications";

export const Route = createFileRoute("/_app/notifications")({
  validateSearch: z.object({
    filter: z.enum(["all", "unread", "important"]).catch("all").default("all"),
    space: z.string().optional(),
  }),
  loader: ({ context: { queryClient } }) => queryClient.ensureQueryData(notificationsQuery),
  component: NotificationsPage,
});
