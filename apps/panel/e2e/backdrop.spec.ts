import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page) {
  await page.goto("/");
  const setup = page.getByRole("heading", { name: "Create the owner account" });
  const signInHeading = page.getByRole("heading", { name: "Sign in" });
  const dashboard = page.getByRole("heading", { name: "Dashboard overview" });
  await expect(setup.or(signInHeading).or(dashboard)).toBeVisible();
  const submit = page.getByRole("button", { name: /Create owner and continue|Sign in/ });
  if (await submit.count()) await expect(submit).toBeEnabled();
  if (await setup.isVisible()) {
    await page.getByLabel("Name").fill("Ada Lovelace");
    await page.getByLabel("Email").fill("ada@example.com");
    await page.locator("#password").fill("correct-horse");
    await page.getByRole("button", { name: "Create owner and continue" }).click();
  } else if (await signInHeading.isVisible()) {
    await page.getByLabel("Email").fill("ada@example.com");
    await page.locator("#password").fill("correct-horse");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await expect(dashboard).toBeVisible();
}

async function expectBackdropCoversViewport(page: Page) {
  const backdrop = page.locator("[data-backdrop]");
  await expect(backdrop).toBeVisible();
  const box = await backdrop.boundingBox();
  const viewport = page.viewportSize();
  expect(box).toBeTruthy();
  expect(viewport).toBeTruthy();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x).toBeLessThanOrEqual(1);
  expect(box!.y).toBeGreaterThanOrEqual(-1);
  expect(box!.y).toBeLessThanOrEqual(1);
  expect(Math.abs(box!.width - viewport!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(box!.height - viewport!.height)).toBeLessThanOrEqual(1);
  const coversHeader = await page.evaluate((x) => {
    const hit = document.elementFromPoint(x, 2);
    return Boolean(hit?.closest("[data-backdrop]"));
  }, Math.max(8, viewport!.width - 12));
  expect(coversHeader).toBe(true);
}

test("dialog, search, and mobile menu backdrops cover the header", async ({ page }) => {
  await signIn(page);

  for (const width of [360, 1440, 1920]) {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    await page.goto("/projects");
    await page.getByRole("button", { name: "New project" }).first().click();
    await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible();
    await expectBackdropCoversViewport(page);
    if (width === 1440) {
      const dir = path.join(process.cwd(), "e2e", "shots");
      await mkdir(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, "dialog-backdrop-1440.png") });
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "New project" })).toBeHidden();

    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible();
    await expectBackdropCoversViewport(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Search" })).toBeHidden();
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Open menu" }).click();
  await expectBackdropCoversViewport(page);
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 1440, height: 900 });
  const theme = page.getByRole("button", { name: /Switch to (dark|light) mode/ });
  if ((await theme.getAttribute("aria-label")) !== "Switch to light mode") await theme.click();
  await page.goto("/projects");
  await page.getByRole("button", { name: "New project" }).first().click();
  await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible();
  await expectBackdropCoversViewport(page);
});
