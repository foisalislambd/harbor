import { expect, test } from "@playwright/test";

test("owner can create an account and open the dashboard", async ({ page }) => {
  await page.goto("/");
  const setup = page.getByRole("heading", { name: "Create the owner account" });
  const signInHeading = page.getByRole("heading", { name: "Sign in" });
  await expect(setup.or(signInHeading)).toBeVisible();
  const submit = page.getByRole("button", { name: /Create owner and continue|Sign in/ });
  await expect(submit).toBeEnabled();
  if (await setup.isVisible()) {
    await page.getByLabel("Name").fill("Ada Lovelace");
    await page.getByLabel("Email").fill("ada@example.com");
    await page.locator("#password").fill("correct-horse");
    await page.getByRole("button", { name: "Create owner and continue" }).click();
  } else {
    await page.getByLabel("Email").fill("ada@example.com");
    await page.locator("#password").fill("correct-horse");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "Dashboard overview" })).toBeVisible();
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Search pages and actions" }).first().click();
  await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible();
});
