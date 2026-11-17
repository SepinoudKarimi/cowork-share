import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { favoritesQuery, requestsQuery } from "@/hooks/queries";
import { CreateRequestPage } from "@/pages/CreateRequest";

export const Route = createFileRoute("/_app/spaces/$spaceId/requests/new")({
  validateSearch: z.object({
    template: z.enum(["bread", "milk", "coffee", "fruit", "office", "rice"]).optional().catch(undefined),
    name: z.string().max(80).optional(),
    favorite: z.string().optional(),
    repeat: z.string().optional(),
  }),
  loader: ({ context: { queryClient }, params }) =>
    Promise.all([queryClient.ensureQueryData(requestsQuery(params.spaceId)), queryClient.ensureQueryData(favoritesQuery)]),
  component: CreateRequestPage,
});
