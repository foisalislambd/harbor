import { expect, test, type Page } from "@playwright/test";

const destinations = {
  items: [
    {
      id: "d1",
      name: "Archive",
      provider: "backblaze_b2",
      provider_name: "Backblaze B2",
      account_id: "",
      access_key_id: "",
      bucket: "archive",
      jurisdiction: "",
      region: "us-west-004",
      endpoint: "",
      allow_over_free: false,
      key_prefix: "harbor",
      used_bytes: 0,
      account_used_bytes: 0,
      free_storage_bytes: 0,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    },
    {
      id: "d2",
      name: "Photos",
      provider: "cloudflare_r2",
      provider_name: "Cloudflare R2",
      account_id: "",
      access_key_id: "",
      bucket: "photos",
      jurisdiction: "",
      region: "",
      endpoint: "",
      allow_over_free: false,
      key_prefix: "harbor",
      used_bytes: 0,
      account_used_bytes: 0,
      free_storage_bytes: 0,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    },
  ],
};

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

async function openNewProject(page: Page) {
  await page.route("**/api/v1/destinations", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(destinations) });
  });
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "New project" }).first().click();
  return page.getByRole("dialog", { name: "New project" });
}

test("create still submits while the destination list is open", async ({ page }) => {
  await signIn(page);
  let posted: string[] | undefined;
  await page.route("**/api/v1/projects", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as { destination_ids?: string[] };
    posted = body.destination_ids;
    // The picker options are stubbed, so they are not rows the server can store.
    body.destination_ids = [];
    await route.continue({ postData: JSON.stringify(body) });
  });
  const dialog = await openNewProject(page);
  await dialog.getByLabel("Name").fill("Nightly");
  await dialog.getByRole("combobox", { name: "Destinations" }).click();
  await dialog.getByRole("option", { name: /Archive/ }).click();
  await expect(dialog.getByRole("listbox")).toBeVisible();
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  expect(posted).toEqual(["d1"]);
  await expect(page.getByRole("link", { name: /Nightly/ })).toBeVisible();
});

test("escape closes the destination list before the new project dialog", async ({ page }) => {
  await signIn(page);
  const dialog = await openNewProject(page);
  await dialog.getByRole("combobox", { name: "Destinations" }).click();
  await expect(dialog.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("listbox")).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
