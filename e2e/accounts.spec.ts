import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// FLT-ACC-01, 03, 06 through the real UI, API and database. The names are unique per project so the
// four viewport projects, which share one database, do not collide.
test("create an account, correct its balance, and exclude it from forecasts", async ({ page }, info) => {
  test.setTimeout(300_000); // each save is a few database round trips; the shared Neon test branch can be slow
  const slow = { timeout: 120_000 };
  const name = `Current ${info.project.name}`;

  await page.goto("/accounts");
  await expect(page.getByRole("heading", { name: "Accounts", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: /add account/i }).first().click();
  await page.getByLabel("Account name").fill(name);
  await page.getByLabel(/opening balance/i).fill("415,000");
  await page.getByRole("button", { name: "Add account" }).click();

  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
  await expect(card.getByText("₦415,000")).toBeVisible(slow);

  await card.getByRole("button", { name: "Correct balance" }).click();
  await card.getByLabel(/balance in your bank now/i).fill("412,300");
  await card.getByRole("button", { name: "Save correction" }).click();
  await expect(card.getByText("₦412,300")).toBeVisible(slow);

  await card.getByLabel("Include in forecasts").uncheck();
  await expect(card.getByText("Not in forecasts")).toBeVisible(slow);
});

test("shows validation errors without leaving the form", async ({ page }) => {
  await page.goto("/accounts/new");
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByText("Enter a name")).toBeVisible();
  await expect(page).toHaveURL(/\/accounts\/new/);
});

for (const theme of ["light", "dark"] as const) {
  for (const path of ["/accounts", "/accounts/new"]) {
    test(`axe: ${path} (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("float-theme", t), theme);
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });
  }
}
