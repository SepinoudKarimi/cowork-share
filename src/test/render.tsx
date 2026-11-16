import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { SESSION_KEY } from "@/api/mock/demoApi";
import { App } from "@/App";

/** Render the whole app (router + query client + demo backend) at `route`, signed in as `user` (or signed out with null). */
export function renderApp(route = "/", { user = "u-jordan" }: { user?: string | null } = {}) {
  if (user) sessionStorage.setItem(SESSION_KEY, user);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } } });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...result, queryClient, user: userEvent.setup() };
}
