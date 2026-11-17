import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SESSION_KEY } from "@/api/mock/demoApi";
import { createAppRouter } from "@/router";

/** Render the whole app (router + query client + demo backend) at `route`, signed in as `user` (or signed out with null). */
export function renderApp(route = "/", { user = "u-jordan" }: { user?: string | null } = {}) {
  if (user) sessionStorage.setItem(SESSION_KEY, user);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } } });
  const router = createAppRouter(queryClient, { history: createMemoryHistory({ initialEntries: [route] }) });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...result, queryClient, router, user: userEvent.setup() };
}
