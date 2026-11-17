import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("bread sharing journey: create → discover → join → matched → notified → purchased → history", async ({ context }) => {
  test.setTimeout(120_000);
  // Two members in the same browser profile (shared demo data) but separate tabs (separate sessions).
  const alex = await context.newPage();
  const sam = await context.newPage();
  const item = `E2E Sourdough ${Date.now()}`;

  // 1. A user signs in and opens the dashboard.
  await alex.bringToFront();
  await signIn(alex, "Alex Rivera");
  await expect(alex.getByRole("heading", { name: "Everything you're sharing" })).toBeVisible();

  // 2. A member creates a bread-sharing request.
  await alex.goto("/spaces/s-juniper/requests/new?template=bread");
  await alex.getByLabel("Item name").fill(item);
  await expect(alex.getByLabel("Total estimated price")).toHaveValue("6");
  await alex.getByTestId("create-submit").click();
  await expect(alex.getByRole("heading", { name: item })).toBeVisible();
  await expect(alex.getByTestId("remaining-units")).toHaveText("50% available");

  // 3. Another member discovers the request (and was notified about it).
  await sam.bringToFront();
  await signIn(sam, "Sam Okafor", "/notifications");
  await expect(sam.getByTestId("notification-item").filter({ hasText: item }).first()).toContainText("Join and pay only $3.00!");
  await sam.goto("/spaces/s-juniper/requests");
  await sam.getByRole("searchbox", { name: "Search requests" }).fill(item);
  await expect(sam.getByTestId("results-count")).toHaveText("1 request");
  const card = sam.locator('[data-testid^="request-card-"]').filter({ hasText: item });
  await expect(card.getByTestId("card-remaining")).toHaveText("50% left · $3.00");

  // 4. They join; the dialog recalculates portions and cost live.
  await card.getByRole("button", { name: "Join" }).click();
  const dialog = sam.getByRole("dialog");
  await expect(dialog.getByTestId("join-cost")).toHaveText("$1.50");
  await dialog.getByRole("button", { name: "All left (50%)" }).click();
  await expect(dialog.getByTestId("join-cost")).toHaveText("$3.00");
  await dialog.getByTestId("join-submit").click();
  await expect(dialog.getByText("You're in!")).toBeVisible();
  await dialog.getByRole("button", { name: "Open request & chat" }).click();

  // 5. The request becomes fully matched.
  await expect(sam.getByTestId("claimed-summary")).toHaveText("2 members · 100% claimed");
  await expect(sam.getByTestId("participant-cost")).toHaveText(["$3.00", "$3.00"]);
  await expect(sam.getByRole("button", { name: "I'll buy it" })).toBeVisible();

  // 6. Participants receive the appropriate notifications (delivered in real time to Alex's tab).
  await alex.bringToFront();
  await alex.goto("/notifications");
  await expect(alex.getByTestId("notification-item").filter({ hasText: `Sam joined ${item}` })).toBeVisible();
  await expect(alex.locator('[data-testid="notification-item"][data-type="fully_matched"]').filter({ hasText: item })).toBeVisible();

  // 7. The purchase is arranged and marked completed with the real receipt total.
  await alex.goto(sam.url().replace(/^https?:\/\/[^/]+/, ""));
  await alex.getByRole("button", { name: "I'll buy it" }).click();
  await alex.getByTestId("confirm-action").click();
  await alex.getByRole("button", { name: "Confirm purchase" }).click();
  await alex.getByLabel("Amount paid").fill("5.80");
  await alex.getByTestId("complete-submit").click();
  await expect(alex.getByTestId("status-hint")).toHaveText("This item was bought and shared. 🎉");
  await expect(alex.getByTestId("participant-cost")).toHaveText(["$2.90", "$2.90"]);

  await sam.bringToFront();
  await sam.goto("/notifications");
  await expect(sam.locator('[data-testid="notification-item"][data-type="purchase_confirmed"]').filter({ hasText: item })).toContainText(
    "Your share: $2.90",
  );

  // 8. The completed request shows up in activity history.
  await sam.goto("/activity?tab=completed");
  const row = sam.locator('[data-testid^="activity-row-"]').filter({ hasText: item });
  await expect(row).toBeVisible();
  await expect(row).toContainText("$2.90");
  await expect(sam.getByTestId("total-saved")).not.toHaveText("$0.00");
});
