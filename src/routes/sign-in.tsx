import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { sessionQuery } from "@/hooks/queries";
import { safeRedirect } from "@/lib/redirect";
import { SignInPage } from "@/pages/SignIn";

export const Route = createFileRoute("/sign-in")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  beforeLoad: async ({ context, search }) => {
    if (await context.queryClient.ensureQueryData(sessionQuery)) throw redirect({ to: safeRedirect(search.redirect) });
  },
  component: SignInPage,
});
