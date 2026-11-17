import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "./render";

describe("authentication & authorization", () => {
  it("shows the sign-in screen when signed out, then the dashboard after signing in", async () => {
    const { user } = renderApp("/", { user: null });
    expect(await screen.findByRole("heading", { name: "Sign in as a member" })).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Jordan Lee/ }));
    expect(await screen.findByRole("heading", { name: "Everything you're sharing" })).toBeInTheDocument();
    expect(screen.getByText(/Jordan 👋/)).toBeInTheDocument();
  });

  it("protects deep links: a signed-out visitor must sign in first, then lands on the request", async () => {
    const { user } = renderApp("/requests/r-bread", { user: null });
    await user.click(await screen.findByRole("button", { name: /Sam Okafor/ }));
    expect(await screen.findByRole("heading", { name: "Sourdough loaf" })).toBeInTheDocument();
  });

  it("does not reveal requests from a Space the member doesn't belong to", async () => {
    renderApp("/spaces/s-north/requests/r-north-coffee");
    expect(await screen.findByText("This Space isn't available")).toBeInTheDocument();
    expect(screen.queryByText("Espresso beans, 500g")).not.toBeInTheDocument();
  });

  it("treats a request under the wrong Space in the URL as not found", async () => {
    renderApp("/spaces/s-berlin/requests/r-bread");
    expect(await screen.findByText(/isn't available|not found/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sourdough loaf" })).not.toBeInTheDocument();
  });

  it("protects invite links: signing in returns the visitor to the invite preview", async () => {
    const { user } = renderApp("/join/RIVERSID-3NHU-6CYA", { user: null });
    expect(await screen.findByText("Sign in to accept your invitation.")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Lena/ }));
    expect(await screen.findByTestId("invite-preview")).toHaveTextContent("Riverside Neighbors");
  });

  it("only offers cancel to the creator", async () => {
    renderApp("/spaces/s-juniper/requests/r-bread", { user: "u-jordan" });
    await screen.findByRole("heading", { name: "Sourdough loaf" });
    expect(screen.queryByRole("button", { name: "Cancel request" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join sharing" })).toBeInTheDocument();
  });

  it("lets the creator cancel after confirming", async () => {
    const { user } = renderApp("/spaces/s-juniper/requests/r-bread", { user: "u-alex" });
    await user.click(await screen.findByRole("button", { name: "Cancel request" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel request" }));
    expect(await screen.findByText("The creator cancelled this request.")).toBeInTheDocument();
  });

  it("signs out from the user menu", async () => {
    const { user } = renderApp("/");
    await user.click(await screen.findByTestId("user-menu"));
    await user.click(await screen.findByRole("menuitem", { name: /Sign out/ }));
    expect(await screen.findByRole("heading", { name: "Sign in as a member" })).toBeInTheDocument();
  });
});
