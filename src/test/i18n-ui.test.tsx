import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { readDb, writeDb } from "@/api/mock/store";
import i18n, { LANGUAGE_STORAGE_KEY } from "@/i18n";
import { renderApp } from "./render";

async function pickLanguage(user: ReturnType<typeof renderApp>["user"], native: string) {
  await user.click(await screen.findByTestId("language-menu"));
  await user.click(await screen.findByRole("menuitemradio", { name: new RegExp(native) }));
}

describe("language switching", () => {
  it("switches between English, German and Persian instantly, with RTL for Persian", async () => {
    const { user } = renderApp("/");
    expect(await screen.findByRole("heading", { name: "Everything you're sharing" })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe("ltr");

    await pickLanguage(user, "Deutsch");
    expect(await screen.findByRole("heading", { name: "Alles, was du teilst" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Spaces" }).length).toBeGreaterThan(0);
    expect(document.documentElement.lang).toBe("de");
    expect(document.documentElement.dir).toBe("ltr");

    await pickLanguage(user, "فارسی");
    expect(await screen.findByRole("heading", { name: "هر چه تقسیم می‌کنید" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "فضاها" }).length).toBeGreaterThan(0);
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("fa");

    await pickLanguage(user, "English");
    expect(await screen.findByRole("heading", { name: "Everything you're sharing" })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("persists the choice on the device and on the signed-in member's profile", async () => {
    const { user } = renderApp("/settings");
    await user.click(await screen.findByRole("radio", { name: /Deutsch/ }));
    expect(await screen.findByRole("heading", { name: "Einstellungen" })).toBeInTheDocument();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("de");
    await waitFor(async () => {
      const db = await readDb();
      expect(db.profiles.find((p) => p.id === "u-jordan")!.locale).toBe("de");
    });
  });

  it("applies the language saved on the profile when the member signs in", async () => {
    // First render seeds the DB; then save Persian on Mia's profile.
    const first = renderApp("/", { user: "u-mia" });
    await screen.findByRole("heading", { name: "Everything you're sharing" });
    await writeDb((db) => {
      db.profiles.find((p) => p.id === "u-mia")!.locale = "fa";
    });
    first.unmount();

    renderApp("/", { user: "u-mia" });
    expect(await screen.findByRole("heading", { name: "هر چه تقسیم می‌کنید" })).toBeInTheDocument();
    expect(i18n.resolvedLanguage).toBe("fa");
  });

  it("translates statuses, numbers and money in Persian", async () => {
    await i18n.changeLanguage("fa");
    renderApp("/spaces/s-juniper/requests/r-coffee");
    expect(await screen.findByTestId("claimed-summary")).toHaveTextContent("۳ عضو · ۱۰۰٪ رزرو شده");
    expect(screen.getAllByText("کامل شده").length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("participant-cost")[0]!.textContent).toMatch(/[۰-۹]/);
  });

  it("shows translated validation messages", async () => {
    await i18n.changeLanguage("de");
    const { user } = renderApp("/spaces/s-juniper/requests/new");
    await user.click(await screen.findByTestId("create-submit"));
    expect(await screen.findByText("Was kaufst du?")).toBeInTheDocument();
    expect(screen.getByText("Gib den geschätzten Gesamtpreis ein.")).toBeInTheDocument();
  });
});
