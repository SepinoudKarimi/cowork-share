import { expect, type Page } from "@playwright/test";

/** Sign in through the demo member picker. Each Playwright page is its own tab with its own session. */
export async function signIn(page: Page, name: string, path = "/") {
  await page.goto(path);
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("user-menu")).toBeVisible();
}

const LANG_CODE = { English: "en", Deutsch: "de", فارسی: "fa" } as const;

/** Pick a language from the header menu and wait until the document actually switched. */
export async function switchLanguage(page: Page, native: keyof typeof LANG_CODE) {
  await expect(async () => {
    const menu = page.getByRole("menu");
    if (!(await menu.isVisible())) await page.getByTestId("language-menu").click();
    // Wait for the open animation to finish so the click isn't swallowed mid-transition.
    await expect(menu).toHaveAttribute("data-state", "open");
    await page.waitForFunction(() => document.querySelector('[role="menu"]')?.getAnimations().length === 0);
    await page.getByRole("menuitemradio", { name: new RegExp(native) }).click({ timeout: 3000 });
    await expect(page.locator("html")).toHaveAttribute("lang", LANG_CODE[native], { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
}

/** True when nothing overflows the viewport horizontally (a common RTL/mobile layout bug). */
export async function hasNoHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}
