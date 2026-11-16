import { expect, type Page } from "@playwright/test";

/** Sign in through the demo member picker. Each Playwright page is its own tab with its own session. */
export async function signIn(page: Page, name: string, path = "/") {
  await page.goto(path);
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("user-menu")).toBeVisible();
}

export async function switchLanguage(page: Page, native: "English" | "Deutsch" | "فارسی") {
  await page.getByTestId("language-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(native) }).click();
}

/** True when nothing overflows the viewport horizontally (a common RTL/mobile layout bug). */
export async function hasNoHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}
