import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const widths = [360, 390, 768, 1024, 1280, 1440] as const;
const shotWidths = new Set([360, 768, 1440]);

const pages = [
  { path: "/", name: "dashboard", heading: "Dashboard overview" },
  { path: "/projects", name: "projects", heading: "Projects" },
  { path: "/backups", name: "backups", heading: "Backups" },
  { path: "/destinations", name: "destinations", heading: "Destinations" },
  { path: "/destinations/new", name: "destination-new", heading: "Add destination" },
  { path: "/settings", name: "settings", heading: "Settings" },
  { path: "/guide", name: "guide", heading: "API guide" },
  { path: "/activity", name: "activity", heading: "Activity" },
];

async function assertFits(page: Page, label: string) {
  const result = await page.evaluate(() => {
    const doc = document.documentElement;
    const offenders: string[] = [];
    document.body.querySelectorAll("*").forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") return;
      if (style.position === "fixed" || style.position === "absolute") return;
      const overflowX = style.overflowX;
      if (overflowX === "auto" || overflowX === "scroll" || overflowX === "hidden" || overflowX === "clip") return;
      if (node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 2) {
        const cls = typeof node.className === "string" ? node.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
        offenders.push(
          `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ""}${cls ? `.${cls}` : ""} ${node.scrollWidth}>${node.clientWidth}`,
        );
      }
    });
    const main = document.getElementById("admin-main");
    const aside = document.querySelector("aside");
    let underSidebar = 0;
    if (main && aside) {
      const content = main.getBoundingClientRect();
      const nav = aside.getBoundingClientRect();
      const visible = nav.right > 1 && nav.left < window.innerWidth - 1 && nav.width > 40;
      if (visible && content.left < nav.right - 1) underSidebar = Math.round(nav.right - content.left);
    }
    return {
      pageOverflow: doc.scrollWidth - doc.clientWidth,
      offenders: offenders.slice(0, 8),
      underSidebar,
    };
  });
  expect(result.pageOverflow, `${label} document overflow\n${result.offenders.join("\n")}`).toBeLessThanOrEqual(1);
  expect(result.offenders, `${label}\n${result.offenders.join("\n")}`).toEqual([]);
  expect(result.underSidebar, `${label} content under sidebar`).toBeLessThanOrEqual(1);
}

async function shot(page: Page, name: string) {
  const dir = path.join(process.cwd(), "e2e", "shots");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  await test.info().attach(name, { path: file, contentType: "image/png" });
}

async function ensureOwner(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const setup = page.getByRole("heading", { name: "Create the owner account" });
  const signIn = page.getByRole("heading", { name: "Sign in" });
  const dashboard = page.getByRole("heading", { name: "Dashboard overview" });
  await expect(setup.or(signIn).or(dashboard)).toBeVisible();
  if (await setup.isVisible()) {
    await page.getByLabel("Name").fill("Ada Lovelace");
    await page.getByLabel("Email").fill("ada@example.com");
    await page.locator("#password").fill("correct-horse");
    await page.getByRole("button", { name: "Create owner and continue" }).click();
  } else if (await signIn.isVisible()) {
    await page.getByLabel("Email").fill("ada@example.com");
    await page.locator("#password").fill("correct-horse");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await expect(dashboard).toBeVisible();
  await page.evaluate(async () => {
    const listed = await fetch("/api/v1/projects", { headers: { "X-Harbor-Request": "1" }, credentials: "include" });
    const body = (await listed.json()) as { items: { id: string; name: string }[] };
    if (body.items.some((item) => item.name === "Ledger")) return;
    await fetch("/api/v1/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Harbor-Request": "1" },
      credentials: "include",
      body: JSON.stringify({ name: "Ledger", retention_count: 14, retention_days: 30, quota_bytes: 0 }),
    });
  });
}

test("signed-out layouts fit every viewport", async ({ page }) => {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Create the owner account|Sign in/ })).toBeVisible();
    await assertFits(page, `auth ${width}`);
    if (shotWidths.has(width)) await shot(page, `auth-${width}`);
  }
});

test("signed-in pages, dialogs, and project detail fit every viewport", async ({ page }) => {
  await ensureOwner(page);
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    for (const entry of pages) {
      await page.goto(entry.path);
      await expect(page.getByRole("heading", { name: entry.heading, exact: true })).toBeVisible();
      await assertFits(page, `${entry.name} ${width}`);
      if (shotWidths.has(width)) await shot(page, `${entry.name}-${width}`);
    }
    await page.goto("/projects");
    await page.getByRole("link", { name: /Ledger/ }).click();
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Ledger" })).toBeVisible();
    await expect(page.getByText("No destinations yet")).toBeVisible();
    await assertFits(page, `project ${width}`);
    if (shotWidths.has(width)) await shot(page, `project-${width}`);
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/projects");
  await page.getByRole("button", { name: "New project" }).first().click();
  const projectDialog = page.getByRole("dialog", { name: "New project" });
  await expect(projectDialog).toBeVisible();
  await expect(projectDialog.getByText("No destinations yet")).toBeVisible();
  await assertFits(page, "new project dialog 360");
  const projectBox = await projectDialog.boundingBox();
  expect(projectBox).toBeTruthy();
  expect(projectBox!.x).toBeGreaterThanOrEqual(-1);
  expect(projectBox!.width).toBeLessThanOrEqual(362);
  expect(projectBox!.y + projectBox!.height).toBeLessThanOrEqual(804);
  await shot(page, "dialog-project-360");
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Search pages and actions" }).first().click();
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search).toBeVisible();
  await assertFits(page, "search dialog 360");
  const searchBox = await search.boundingBox();
  expect(searchBox!.x).toBeGreaterThanOrEqual(-1);
  expect(searchBox!.x + searchBox!.width).toBeLessThanOrEqual(361);
  await shot(page, "dialog-search-360");
});
