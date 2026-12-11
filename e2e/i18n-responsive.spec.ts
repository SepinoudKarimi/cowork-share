import { expect, test } from "@playwright/test";
import { hasNoHorizontalOverflow, signIn, switchLanguage } from "./helpers";

test.describe("languages & layout @mobile", () => {
  test("switches between English, German and Persian without reloading", async ({ page }) => {
    await signIn(page, "Jordan Lee");
    const html = page.locator("html");
    await expect(html).toHaveAttribute("dir", "ltr");

    await switchLanguage(page, "Deutsch");
    await expect(page.getByRole("heading", { name: "Alles, was du teilst" })).toBeVisible();
    await expect(html).toHaveAttribute("lang", "de");
    await expect(html).toHaveAttribute("dir", "ltr");

    await switchLanguage(page, "فارسی");
    await expect(page.getByRole("heading", { name: "هر چه تقسیم می‌کنید" })).toBeVisible();
    await expect(html).toHaveAttribute("lang", "fa");
    await expect(html).toHaveAttribute("dir", "rtl");
    expect(await hasNoHorizontalOverflow(page)).toBe(true);

    // Persisted across sessions (reload keeps Persian).
    await page.reload();
    // Wait for the app to re-hydrate and re-apply the persisted language before asserting.
    await expect(page.locator("html")).toHaveAttribute("lang", "fa");
    await expect(page.getByRole("heading", { name: "هر چه تقسیم می‌کنید" })).toBeVisible();
    await expect(html).toHaveAttribute("dir", "rtl");

    await switchLanguage(page, "English");
    await expect(page.getByRole("heading", { name: "Everything you're sharing" })).toBeVisible();
    await expect(html).toHaveAttribute("dir", "ltr");
  });

  test("Persian RTL layout works on key screens", async ({ page, isMobile }) => {
    test.setTimeout(90_000); // walks through every major screen
    await signIn(page, "Jordan Lee");
    await switchLanguage(page, "فارسی");

    for (const path of [
      "/",
      "/spaces",
      "/spaces/s-juniper/dashboard",
      "/spaces/s-juniper/requests",
      "/spaces/s-juniper/requests/r-eggs",
      "/spaces/s-berlin/requests/new",
      "/spaces/s-berlin/members",
      "/join/BERLIN-H4KQ-7XMP",
      "/activity",
      "/notifications",
      "/settings",
    ]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      expect(await hasNoHorizontalOverflow(page), `overflow on ${path}`).toBe(true);
    }

    const viewport = page.viewportSize()!;
    if (isMobile) {
      // Bottom navigation is visible on phones.
      await expect(page.getByRole("navigation", { name: "ناوبری اصلی" }).last()).toBeVisible();
    } else {
      // The sidebar moves to the right edge in RTL.
      const box = await page.locator("aside").first().boundingBox();
      expect(box!.x).toBeGreaterThan(viewport.width / 2);
    }

    // Numbers and money use Persian digits; the join dialog opens and works in RTL.
    await page.goto("/spaces/s-juniper/requests/r-eggs");
    await expect(page.getByTestId("claimed-summary")).toContainText("۷۵٪");
    await page.getByRole("button", { name: "پیوستن به اشتراک" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("join-units")).toHaveText(/[۰-۹]+ eggs/);
    await expect(dialog.getByTestId("join-submit")).toBeVisible();
    expect(await hasNoHorizontalOverflow(page)).toBe(true);
  });

  test("detects the browser language on the first visit", async ({ browser }) => {
    const context = await browser.newContext({ locale: "de-DE" });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Als Mitglied anmelden" })).toBeVisible();
    await context.close();
  });

  test("desktop and mobile layouts render the dashboard without overflow", async ({ page, isMobile }) => {
    await signIn(page, "Jordan Lee");
    await expect(page.getByRole("heading", { name: "Everything you're sharing" })).toBeVisible();
    expect(await hasNoHorizontalOverflow(page)).toBe(true);
    if (isMobile) await expect(page.getByTestId("mobile-create").last()).toBeVisible();
    else await expect(page.locator("aside").first()).toBeVisible();
  });
});
