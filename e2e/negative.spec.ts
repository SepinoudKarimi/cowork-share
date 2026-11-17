import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test.describe("negative scenarios", () => {
  test("unauthorized access: deep links require sign-in, other spaces stay hidden", async ({ page }) => {
    await page.goto("/spaces/s-juniper/requests/r-bread");
    await expect(page.getByRole("heading", { name: "Sign in as a member" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sourdough loaf" })).toHaveCount(0);

    await page.getByRole("button", { name: /Jordan Lee/ }).click();
    await expect(page.getByRole("heading", { name: "Sourdough loaf" })).toBeVisible();

    // Jordan is not a member of North Studio: neither the Space nor its requests are reachable.
    await page.goto("/spaces/s-north/requests/r-north-coffee");
    await expect(page.getByText("This Space isn't available")).toBeVisible();
    await expect(page.getByText("Espresso beans, 500g")).toHaveCount(0);
  });

  test("expired requests cannot be joined", async ({ page }) => {
    await signIn(page, "Jordan Lee", "/spaces/s-juniper/requests/r-avocado");
    await expect(page.getByTestId("status-hint")).toHaveText("The deadline passed before the item was fully matched.");
    await expect(page.getByRole("button", { name: "Join sharing" })).toHaveCount(0);
  });

  test("invalid quantities and prices are rejected before submitting", async ({ page }) => {
    await signIn(page, "Jordan Lee", "/spaces/s-juniper/requests/new");
    await page.getByLabel("Item name").fill("Eggs");
    await page.getByLabel("Total estimated price").fill("0");
    await page.getByText("Pieces", { exact: true }).click();
    await page.getByLabel("Total quantity").fill("1");
    await page.getByTestId("create-submit").click();
    await expect(page.getByText("Enter the estimated total price.")).toBeVisible();
    await expect(page.getByText("At least 2 so it can be shared.")).toBeVisible();
    await expect(page).toHaveURL(/\/requests\/new/);
  });

  test("the join dialog cannot exceed what is left", async ({ page }) => {
    await signIn(page, "Jordan Lee", "/spaces/s-juniper/requests/r-eggs");
    await page.getByRole("button", { name: "Join sharing" }).click();
    const dialog = page.getByRole("dialog");
    const more = dialog.getByRole("button", { name: "More" });
    while (await more.isEnabled()) await more.click();
    await expect(dialog.getByTestId("join-units")).toHaveText("3 eggs");
  });

  test("simultaneous attempts to claim the last portion: exactly one wins", async ({ context }) => {
    const jordan = await context.newPage();
    const sam = await context.newPage();
    await jordan.bringToFront();
    await signIn(jordan, "Jordan Lee", "/spaces/s-juniper/requests/r-bread");
    await sam.bringToFront();
    await signIn(sam, "Sam Okafor", "/spaces/s-juniper/requests/r-bread");

    for (const p of [jordan, sam]) {
      await p.bringToFront();
      await p.getByRole("button", { name: "Join sharing" }).click();
      await p.getByRole("dialog").getByRole("button", { name: "All left (50%)" }).click();
    }
    // Fire both claims at the same time.
    await Promise.all([jordan.getByTestId("join-submit").click(), sam.getByTestId("join-submit").click()]);

    const won = async (p: typeof jordan) => p.getByTestId("join-success").isVisible();
    await expect.poll(async () => (await Promise.all([won(jordan), won(sam)])).filter(Boolean).length, { timeout: 10_000 }).toBe(1);
    const loser = (await won(jordan)) ? sam : jordan;
    await expect(loser.getByText(/Someone just claimed the rest|no longer accepting members/)).toBeVisible();

    await loser.reload();
    await expect(loser.getByTestId("claimed-summary")).toHaveText("2 members · 100% claimed");
  });
});
