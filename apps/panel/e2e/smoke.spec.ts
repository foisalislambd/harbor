import { expect, test } from "@playwright/test";

test("owner can create an account and open the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Create the owner account" })).toBeVisible();
  await page.getByLabel("Name").fill("Ada Lovelace");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.locator("#password").fill("correct-horse");
  await page.getByRole("button", { name: "Create owner and continue" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard overview" })).toBeVisible();
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Search pages and actions" }).first().click();
  await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible();
});
