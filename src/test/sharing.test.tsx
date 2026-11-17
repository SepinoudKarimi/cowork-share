import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "./render";

describe("creating a sharing request", () => {
  it("shows validation errors instead of submitting an incomplete form", async () => {
    const { user } = renderApp("/spaces/s-juniper/requests/new");
    await user.click(await screen.findByTestId("create-submit"));
    expect(await screen.findByText("What are you buying?")).toBeInTheDocument();
    expect(screen.getByText("Enter the estimated total price.")).toBeInTheDocument();
    expect(screen.getByLabelText("Item name")).toHaveAttribute("aria-invalid", "true");

    await user.type(screen.getByLabelText("Total estimated price"), "abc");
    // Letters are stripped as you type; the field stays empty → still invalid.
    expect(screen.getByLabelText("Total estimated price")).toHaveValue("");
  });

  it("creates a bread request and opens it with the right split", async () => {
    const { user } = renderApp("/spaces/s-juniper/requests/new");
    await user.type(await screen.findByLabelText("Item name"), "Rye bread");
    await user.type(screen.getByLabelText("Total estimated price"), "6");
    // The live preview shows what coworkers will be told.
    expect(screen.getByText(/looking for someone to share the remaining 50%\. Join and pay only \$3\.00!/)).toBeInTheDocument();
    await user.click(screen.getByTestId("create-submit"));

    expect(await screen.findByRole("heading", { name: "Rye bread" })).toBeInTheDocument();
    expect(screen.getByTestId("remaining-units")).toHaveTextContent("50% available");
    expect(within(screen.getByTestId("my-share")).getByText("$3.00")).toBeInTheDocument();
  });

  it("fills a template from the quick-start chips", async () => {
    const { user } = renderApp("/spaces/s-juniper/requests/new");
    await user.click(await screen.findByRole("button", { name: "Oat milk, 6-pack" }));
    expect(screen.getByLabelText("Item name")).toHaveValue("Oat milk, 6-pack");
    expect(screen.getByLabelText("Total quantity")).toHaveValue(6);
    expect(screen.getByTestId("creator-units")).toHaveTextContent("2 cartons");
  });
});

describe("joining a request", () => {
  it("recalculates cost, progress and breakdown, and becomes fully matched", async () => {
    const { user } = renderApp("/spaces/s-juniper/requests/r-bread");
    expect(await screen.findByTestId("claimed-summary")).toHaveTextContent("1 member · 50% claimed");

    await user.click(screen.getByRole("button", { name: "Join sharing" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("join-units")).toHaveTextContent("25%");
    expect(within(dialog).getByTestId("join-cost")).toHaveTextContent("$1.50");

    await user.click(within(dialog).getByRole("button", { name: "All left (50%)" }));
    expect(within(dialog).getByTestId("join-cost")).toHaveTextContent("$3.00");
    expect(within(dialog).getByText("Fully matched 🎉")).toBeInTheDocument();

    await user.click(within(dialog).getByTestId("join-submit"));
    expect(await within(dialog).findByText("You're in!")).toBeInTheDocument();
    const closeButtons = within(dialog).getAllByRole("button", { name: "Close" });
    await user.click(closeButtons[closeButtons.length - 1]!);

    await waitFor(() => expect(screen.getByTestId("claimed-summary")).toHaveTextContent("2 members · 100% claimed"));
    expect(screen.getAllByText("Fully matched").length).toBeGreaterThan(0);
    const costs = screen.getAllByTestId("participant-cost").map((el) => el.textContent);
    expect(costs).toEqual(["$3.00", "$3.00"]);
    expect(screen.getByRole("button", { name: /I'll buy it/ })).toBeInTheDocument();
  });

  it("does not let you pick more than what's available", async () => {
    const { user } = renderApp("/spaces/s-juniper/requests/r-eggs");
    await user.click(await screen.findByRole("button", { name: "Join sharing" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "All left (3 eggs)" })).toBeInTheDocument();
    const more = within(dialog).getByRole("button", { name: "More" });
    for (let i = 0; i < 5; i++) if (!more.hasAttribute("disabled")) await user.click(more);
    expect(within(dialog).getByTestId("join-units")).toHaveTextContent("3 eggs");
    expect(more).toBeDisabled();
  });

  it("shows expired requests as closed", async () => {
    renderApp("/spaces/s-juniper/requests/r-avocado");
    expect(await screen.findByText("The deadline passed before the item was fully matched.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Join sharing" })).not.toBeInTheDocument();
  });
});

describe("explore: search and filters", () => {
  it("filters by search text and category", async () => {
    const { user } = renderApp("/spaces/s-juniper/requests");
    await screen.findByTestId("request-card-r-bread");
    await user.type(screen.getByRole("searchbox", { name: "Search requests" }), "egg");
    await waitFor(() => expect(screen.getByTestId("results-count")).toHaveTextContent("1 request"));
    expect(screen.getByTestId("request-card-r-eggs")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    await user.click(screen.getByRole("button", { name: "Office supplies" }));
    await waitFor(() => expect(screen.queryByTestId("request-card-r-bread")).not.toBeInTheDocument());
    expect(screen.getByTestId("request-card-r-sticky")).toBeInTheDocument();
    expect(screen.getByTestId("request-card-r-batteries")).toBeInTheDocument();
  });

  it("shows an empty state with a shortcut to create the request", async () => {
    const { user } = renderApp("/spaces/s-juniper/requests");
    await user.type(await screen.findByRole("searchbox", { name: "Search requests" }), "unicorn");
    expect(await screen.findByText("No matching requests")).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /Create request/ }).map((a) => a.getAttribute("href"));
    expect(links).toContain("/spaces/s-juniper/requests/new?name=unicorn");
  });
});

describe("notifications", () => {
  it("shows unread notifications, marks them read and opens the request", async () => {
    const { user } = renderApp("/notifications");
    expect(await screen.findByText("You have 3 unread updates.")).toBeInTheDocument();
    expect(screen.getByText(/Alex wants to buy Sourdough loaf/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Mark all as read/ }));
    expect(await screen.findByText("You're all caught up.")).toBeInTheDocument();

    await user.click(screen.getByText(/Alex wants to buy Sourdough loaf/));
    expect(await screen.findByRole("heading", { name: "Sourdough loaf" })).toBeInTheDocument();
  });

  it("filters to unread only", async () => {
    const { user } = renderApp("/notifications");
    await screen.findByText("You have 3 unread updates.");
    await user.click(screen.getByRole("button", { name: /^Unread/ }));
    await waitFor(() => expect(screen.getAllByTestId("notification-item")).toHaveLength(3));
  });
});
