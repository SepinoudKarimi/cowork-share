import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { sessionQuery, spacesQuery } from "@/hooks/queries";

/**
 * Authenticated area. The guard runs before any child route loads, so every page below can assume a session.
 * (Authorization is still enforced by the backend on every call — this is about UX, not security.)
 */
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery);
    if (!session) throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    return { session };
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(spacesQuery),
  component: AppShell,
});
