import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { JoinPage } from "@/pages/Join";

export const Route = createFileRoute("/_app/join/")({
  validateSearch: z.object({ code: z.string().max(200).optional() }),
  component: JoinIndex,
});

function JoinIndex() {
  const { code } = Route.useSearch();
  return <JoinPage initialCode={code ?? ""} autoPreview={!!code} />;
}
