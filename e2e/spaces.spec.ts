import { expect, type Page, test } from "@playwright/test";
import { hasNoHorizontalOverflow, signIn } from "./helpers";

const visibleSwitcher = (page: Page) => page.locator('[data-testid="space-switcher"]:visible');
const spaceIdFrom = (page: Page) => new URL(page.url()).pathname.split("/")[2]!;

test("Space lifecycle: create → invite code → another member joins → share → notifications → isolation → switch", async ({ context }) => {
  test.setTimeout(120_000);
  const lena = await context.newPage();
  const mia = await context.newPage();
  const spaceName = `E2E Flat ${Date.now().toString().slice(-5)}`;

  // 1. A brand-new user creates a Space.
  await lena.bringToFront();
  await signIn(lena, "Lena Fischer");
  await expect(lena.getByTestId("onboarding")).toBeVisible();
  await lena.getByRole("link", { name: "Create a Space" }).first().click();
  await lena.getByLabel("Name").fill(spaceName);
  await lena.getByRole("radio", { name: /Household/ }).check();
  await lena.getByTestId("space-submit").click();

  // 2. An invite code is generated and shown right away.
  const dialog = lena.getByRole("dialog");
  await expect(dialog.getByText(`${spaceName} is ready 🎉`)).toBeVisible();
  const code = (await dialog.getByTestId("invite-code").textContent())!.trim();
  expect(code).toMatch(/^E2E-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  await lena.keyboard.press("Escape");
  const spaceId = spaceIdFrom(lena);

  // 3. Another user opens the invite link, signs in, previews and joins.
  await mia.bringToFront();
  await signIn(mia, "Mia Chen", `/join/${code}`);
  await expect(mia.getByTestId("invite-preview")).toContainText(spaceName);
  await mia.getByTestId("join-confirm").click();

  // 4. The member now sees the Space.
  await expect(mia.getByRole("heading", { name: spaceName })).toBeVisible();
  await expect(visibleSwitcher(mia)).toContainText(spaceName);

  // The owner is told about the new member.
  await lena.bringToFront();
  await lena.goto("/notifications");
  await expect(lena.locator('[data-testid="notification-item"][data-type="member_joined"]')).toContainText(`Mia joined ${spaceName}`);

  // 5. The owner creates a request in the Space (weight-based split).
  await lena.goto(`/spaces/${spaceId}/requests/new?template=rice`);
  const rice = `E2E rice ${Date.now().toString().slice(-5)}`;
  await lena.getByLabel("Item name").fill(rice);
  await lena.getByLabel("Total estimated price").fill("12.50");
  await expect(lena.getByTestId("creator-units")).toHaveText("2 kg");
  await expect(lena.getByTestId("creator-cost")).toHaveText("$5.00");
  await lena.getByTestId("create-submit").click();
  await expect(lena.getByRole("heading", { name: rice })).toBeVisible();
  await expect(lena.getByTestId("remaining-units")).toHaveText("3 kg available");

  // 6. The other member is notified, joins, and the costs are calculated per kilogram.
  await mia.bringToFront();
  await mia.goto("/notifications");
  const note = mia.locator('[data-testid="notification-item"][data-type="new_request"]').filter({ hasText: rice });
  await expect(note).toContainText(spaceName);
  await note.click();
  await mia.getByRole("button", { name: "Join sharing" }).click();
  const join = mia.getByRole("dialog");
  await join.getByRole("button", { name: "All left (3 kg)" }).click();
  await expect(join.getByTestId("join-cost")).toHaveText("$7.50");
  await join.getByTestId("join-submit").click();
  await expect(join.getByText("You're in!")).toBeVisible();
  await mia.keyboard.press("Escape");
  await expect(mia.getByTestId("claimed-summary")).toHaveText("2 members · 100% claimed");
  await expect(mia.getByTestId("participant-cost")).toHaveText(["$5.00", "$7.50"]);

  // 7. Isolation: someone outside the Space can't see it or its requests.
  const requestPath = new URL(mia.url()).pathname;
  const sam = await context.newPage();
  await sam.bringToFront();
  await signIn(sam, "Sam Okafor", `/spaces/${spaceId}/dashboard`);
  await expect(sam.getByText("This Space isn't available")).toBeVisible();
  await sam.goto(requestPath);
  await expect(sam.getByText("This Space isn't available")).toBeVisible();
  await expect(sam.getByText(rice)).toHaveCount(0);

  // 8. Switching Spaces shows each Space's own requests.
  await visibleSwitcher(mia).click();
  await mia.bringToFront();
  await mia.getByTestId("switch-to-s-berlin").click();
  await expect(mia.getByRole("heading", { name: "Berlin Apartment" })).toBeVisible();
  await expect(mia.getByText(rice)).toHaveCount(0);
  await expect(visibleSwitcher(mia)).toContainText("Berlin Apartment");
});

test("invite codes: expired and unknown codes are explained, guessing gets rate-limited", async ({ page }) => {
  await signIn(page, "Lena Fischer", "/join/BERLIN-EXPD-2345");
  await expect(page.getByTestId("invite-unusable")).toContainText("This invite code has expired");
  await expect(page.getByTestId("join-confirm")).toHaveCount(0);

  await page.getByRole("button", { name: "Use another code" }).click();
  const input = page.getByLabel("Invite code");
  for (let i = 0; i < 9; i++) {
    await input.fill(`GUESS-2345-6${"ABCDEFGHJ"[i]}7X`);
    await page.getByTestId("join-preview").click();
    await expect(page.getByRole("alert")).toBeVisible();
  }
  await expect(page.getByRole("alert")).toContainText("Too many attempts");
});

test("notification preferences: a muted Space no longer announces new requests", async ({ context }) => {
  test.setTimeout(90_000);
  const jordan = await context.newPage();
  const alex = await context.newPage();
  await jordan.bringToFront();
  await signIn(jordan, "Jordan Lee", "/settings");
  await jordan.getByTestId("level-s-juniper").click();
  await jordan.getByRole("option", { name: "Muted" }).click();
  await expect(jordan.getByTestId("level-s-juniper")).toHaveText("Muted");

  const item = `Muted check ${Date.now()}`;
  await alex.bringToFront();
  await signIn(alex, "Alex Rivera", "/spaces/s-juniper/requests/new?template=bread");
  await alex.getByLabel("Item name").fill(item);
  await alex.getByTestId("create-submit").click();
  await expect(alex.getByRole("heading", { name: item })).toBeVisible();

  // Same in Berlin (not muted) is delivered.
  const item2 = `Berlin check ${Date.now()}`;
  await alex.goto("/spaces/s-berlin/requests/new?template=bread");
  await alex.getByLabel("Item name").fill(item2);
  await alex.getByTestId("create-submit").click();
  await expect(alex.getByRole("heading", { name: item2 })).toBeVisible();

  await jordan.bringToFront();
  await jordan.goto("/notifications");
  await expect(jordan.getByTestId("notification-item").filter({ hasText: item2 })).toBeVisible();
  await expect(jordan.getByTestId("notification-item").filter({ hasText: item })).toHaveCount(0);
});

test.describe("mobile @mobile", () => {
  test("quick create on a phone: pick Space → item → portion & price → publish", async ({ page, isMobile }) => {
    test.skip(!isMobile, "mobile-only workflow");
    await signIn(page, "Jordan Lee");
    await page.getByTestId("mobile-create").last().click();
    await expect(page.getByRole("heading", { name: "Where are you sharing?" })).toBeVisible();
    await page.getByRole("link", { name: /Berlin Apartment/ }).click();

    const item = `Phone olive oil ${Date.now().toString().slice(-4)}`;
    await page.getByLabel("Item name").fill(item);
    await page.getByLabel("Total estimated price").fill("9");
    await page.getByText("Volume", { exact: true }).click();
    await expect(page.getByTestId("creator-units")).toBeVisible();
    expect(await hasNoHorizontalOverflow(page)).toBe(true);
    await page.getByTestId("create-submit").click();
    await expect(page.getByRole("heading", { name: item })).toBeVisible();
    await expect(page).toHaveURL(/\/spaces\/s-berlin\/requests\//);
    expect(await hasNoHorizontalOverflow(page)).toBe(true);
  });
});
