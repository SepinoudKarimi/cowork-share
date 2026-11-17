import { createFileRoute } from "@tanstack/react-router";
import { JoinPage } from "@/pages/Join";

/** Invite links: /join/BERLIN-X7K9-M2QD (signed-out visitors are sent to sign-in and come back here). */
export const Route = createFileRoute("/_app/join/$code")({
  component: JoinWithCode,
});

function JoinWithCode() {
  const { code } = Route.useParams();
  return <JoinPage initialCode={code} autoPreview />;
}
