import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { readDb } from "@/api/mock/store";
import { lastSpaceId } from "@/lib/spaces";
import { renderApp } from "./render";

const CODE_PATTERN = /^[A-Z0-9]+-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;

describe("creating a Space", () => {
  it("validates, creates the Space and opens the invite dialog with a fresh code", async () => {
    const { user } = renderApp("/spaces/new", { user: "u-lena" });
    await user.click(await screen.findByTestId("space-submit"));
    expect(await screen.findByText("Give your Space a name.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Name"), "Lena's Flat");
    await user.click(screen.getByRole("radio", { name: /Family/ }));
    await user.click(screen.getByTestId("space-submit"));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Lena's Flat is ready 🎉")).toBeInTheDocument();
    expect(within(dialog).getByTestId("invite-code").textContent).toMatch(CODE_PATTERN);
    expect(within(dialog).getByTestId("invite-code").textContent).toMatch(/^LENA-/);

    const db = await readDb();
    const space = db.spaces.find((s) => s.name === "Lena's Flat")!;
    expect(space.type).toBe("family");
    expect(db.memberships.find((m) => m.space_id === space.id && m.user_id === "u-lena")?.role).toBe("owner");
  });

  it("shows onboarding to someone without any Space", async () => {
    renderApp("/", { user: "u-lena" });
    expect(await screen.findByTestId("onboarding")).toHaveTextContent("Share purchases with the people around you");
  });
});

describe("joining with an invite code", () => {
  it("previews the Space, then joins an open Space immediately", async () => {
    const { user } = renderApp("/join", { user: "u-lena" });
    await user.type(await screen.findByLabelText("Invite code"), "berlin-h4kq-7xmp");
    await user.click(screen.getByTestId("join-preview"));
    const preview = await screen.findByTestId("invite-preview");
    expect(preview).toHaveTextContent("Berlin Apartment");
    // The preview never leaks requests.
    expect(screen.queryByText(/Basmati/)).not.toBeInTheDocument();

    await user.click(screen.getByTestId("join-confirm"));
    expect(await screen.findByRole("heading", { name: "Berlin Apartment" })).toBeInTheDocument();
    expect((await screen.findAllByText(/Basmati rice/)).length).toBeGreaterThan(0);
    expect(lastSpaceId()).toBe("s-berlin");
  });

  it("explains expired, revoked and unknown codes", async () => {
    const { user } = renderApp("/join/BERLIN-EXPD-2345", { user: "u-lena" });
    expect(await screen.findByTestId("invite-unusable")).toHaveTextContent("This invite code has expired");
    await user.click(screen.getByRole("button", { name: "Use another code" }));

    const input = await screen.findByLabelText("Invite code");
    await user.clear(input);
    await user.type(input, "BERLIN-RVKD-2345");
    await user.click(screen.getByTestId("join-preview"));
    expect(await screen.findByTestId("invite-unusable")).toHaveTextContent("was revoked");
    await user.click(screen.getByRole("button", { name: "Use another code" }));

    const again = await screen.findByLabelText("Invite code");
    await user.clear(again);
    await user.type(again, "NOPE-2345-6789");
    await user.click(screen.getByTestId("join-preview"));
    expect(await screen.findByRole("alert")).toHaveTextContent("That invite code doesn't exist");
  });

  it("needs approval for approval-only Spaces, and the owner can approve", async () => {
    const lena = renderApp("/join/RIVERSID-3NHU-6CYA", { user: "u-lena" });
    await lena.user.click(await screen.findByTestId("join-confirm"));
    expect(await screen.findByTestId("join-pending")).toBeInTheDocument();
    lena.unmount();

    sessionStorage.clear();
    const hana = renderApp("/spaces/s-riverside/members", { user: "u-hana" });
    const row = await screen.findByTestId("join-request-u-lena");
    await hana.user.click(within(row).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(screen.getByTestId("member-u-lena")).toBeInTheDocument());
  });
});

describe("roles and permissions", () => {
  it("hides invite management and member actions from regular members", async () => {
    renderApp("/spaces/s-juniper/members", { user: "u-jordan" });
    await screen.findByTestId("member-list");
    expect(screen.queryByText("Invite codes")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
  });

  it("lets the owner create and revoke invite codes", async () => {
    const { user } = renderApp("/spaces/s-berlin/members", { user: "u-jordan" });
    const list = await screen.findByTestId("invite-list");
    const before = within(list).getAllByRole("button", { name: "Revoke" }).length;
    await user.click(screen.getByTestId("create-invite"));
    await waitFor(() => expect(within(list).getAllByRole("button", { name: "Revoke" })).toHaveLength(before + 1));
    await user.click(within(list).getAllByRole("button", { name: "Revoke" })[0]!);
    await waitFor(() => expect(within(list).getAllByRole("button", { name: "Revoke" })).toHaveLength(before));
  });

  it("does not offer Space settings editing to members", async () => {
    renderApp("/spaces/s-juniper/settings", { user: "u-jordan" });
    expect(await screen.findByText("Only owners and admins can change the Space's details.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Space" })).not.toBeInTheDocument();
  });
});

describe("switching Spaces", () => {
  it("switches from one Space to another and keeps their requests apart", async () => {
    const { user } = renderApp("/spaces/s-berlin/requests", { user: "u-jordan" });
    expect((await screen.findAllByText(/Basmati rice/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("Sourdough loaf")).not.toBeInTheDocument();

    await user.click(screen.getAllByTestId("space-switcher")[0]!);
    await user.click(await screen.findByTestId("switch-to-s-juniper"));
    expect(await screen.findByRole("heading", { name: "Juniper Works" })).toBeInTheDocument();
    expect(screen.queryByText(/Basmati rice/)).not.toBeInTheDocument();
  });
});

describe("notification preferences", () => {
  it("mutes a single Space from the settings page", async () => {
    const { user } = renderApp("/settings", { user: "u-jordan" });
    await user.click(await screen.findByTestId("level-s-juniper"));
    await user.click(await screen.findByRole("option", { name: "Muted" }));
    await waitFor(async () => {
      const db = await readDb();
      expect(db.space_prefs.find((p) => p.space_id === "s-juniper" && p.user_id === "u-jordan")?.level).toBe("muted");
    });
  });
});
