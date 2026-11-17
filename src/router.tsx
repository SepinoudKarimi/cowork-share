import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { PageError, PageLoading } from "@/components/feedback";
import { routeTree } from "./routeTree.gen";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: true } },
  });
}

export function createAppRouter(queryClient: QueryClient, opts: { history?: Parameters<typeof createRouter>[0]["history"] } = {}) {
  return createRouter({
    routeTree,
    context: { queryClient },
    history: opts.history,
    // Loaders read through the Query cache, so let TanStack Query decide freshness.
    defaultPreloadStaleTime: 0,
    defaultPreload: "intent",
    scrollRestoration: true,
    defaultPendingComponent: PageLoading,
    defaultPendingMs: 150,
    defaultErrorComponent: PageError,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
