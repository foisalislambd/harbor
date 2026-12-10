import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

type Box = { key: string; x: number; y: number; w: number; h: number };

async function signIn(page: Page) {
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
}

async function boxes(scope: Locator): Promise<Box[]> {
  return scope.locator("[data-layout]").evaluateAll((els) =>
    els.map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        key: el.getAttribute("data-layout") || "",
        x: rect.x,
        y: rect.y,
        w: rect.width,
        h: rect.height,
      };
    }),
  );
}

function assertStable(before: Box[], after: Box[]) {
  const afterByKey = new Map<string, Box[]>();
  for (const box of after) {
    const list = afterByKey.get(box.key) ?? [];
    list.push(box);
    afterByKey.set(box.key, list);
  }
  const used = new Map<string, number>();
  for (const box of before) {
    const list = afterByKey.get(box.key);
    if (!list?.length) continue;
    const index = used.get(box.key) ?? 0;
    const next = list[index];
    if (!next) continue;
    used.set(box.key, index + 1);
    expect(Math.abs(next.x - box.x), `${box.key} x ${box.x}->${next.x}`).toBeLessThanOrEqual(6);
    expect(Math.abs(next.y - box.y), `${box.key} y ${box.y}->${next.y} h ${box.h}->${next.h}`).toBeLessThanOrEqual(6);
    expect(Math.abs(next.w - box.w), `${box.key} width`).toBeLessThanOrEqual(6);
    expect(Math.abs(next.h - box.h), `${box.key} height ${box.w}x${box.h} -> ${next.w}x${next.h}`).toBeLessThanOrEqual(8);
  }
}

test("skeletons match the loaded layout", async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync("e2e/shots", { recursive: true });
  await signIn(page);
  const projectId = await page.evaluate(async () => {
    const headers = { "Content-Type": "application/json", "X-Harbor-Request": "1" };
    const listed = await fetch("/api/v1/projects", { credentials: "include", headers: { "X-Harbor-Request": "1" } }).then((res) => res.json());
    const existing = (listed.items as { id: string; name: string }[]).find((item) => item.name === "Atlas");
    const id = existing?.id ?? await fetch("/api/v1/projects", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ name: "Atlas", description: "nightly", retention_count: 14, retention_days: 30, quota_bytes: 0 }),
    }).then(async (res) => {
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()).id as string;
    });
    const backups = await fetch(`/api/v1/backups?project_id=${id}`, { credentials: "include", headers: { "X-Harbor-Request": "1" } }).then((res) => res.json());
    if ((backups.items as unknown[]).length === 0) {
      const body = new FormData();
      body.set("file", new File(["hello harbor"], "nightly.tar.gz", { type: "application/gzip" }));
      body.set("name", "nightly.tar.gz");
      body.set("kind", "archive");
      body.set("source", "panel");
      const uploaded = await fetch(`/api/v1/projects/${id}/backups`, { method: "POST", credentials: "include", body, headers: { "X-Harbor-Request": "1" } });
      if (!uploaded.ok) throw new Error(await uploaded.text());
    }
    return id;
  });

  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/auth/")) {
      await route.continue();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 900));
    await route.continue();
  });

  const pages: { path: string; skeleton: string; shot: string; widths: number[] }[] = [
    { path: "/", skeleton: "dashboard", shot: "dashboard", widths: [1440, 360] },
    { path: "/projects", skeleton: "projects", shot: "projects", widths: [1440, 360] },
    { path: `/projects/${projectId}`, skeleton: "project", shot: "project", widths: [1440, 360] },
    { path: "/backups", skeleton: "backups", shot: "backups", widths: [1440, 360] },
    { path: "/destinations", skeleton: "destinations", shot: "destinations", widths: [1440] },
    { path: "/destinations/new", skeleton: "destination-new", shot: "destination-new", widths: [1440] },
    { path: "/settings", skeleton: "settings", shot: "settings", widths: [1440] },
    { path: "/activity", skeleton: "activity", shot: "activity", widths: [1440] },
  ];

  for (const entry of pages) {
    for (const width of entry.widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(entry.path);
      const region = page.locator(`[data-skeleton="${entry.skeleton}"]`);
      await expect(region).toBeVisible({ timeout: 15_000 });
      const before = await boxes(page.locator(".admin-content"));
      const saveShot = (entry.shot === "dashboard" || entry.shot === "projects" || entry.shot === "project" || entry.shot === "backups")
        && (width === 1440 || (width === 360 && entry.shot === "dashboard"));
      if (saveShot) await page.screenshot({ path: `e2e/shots/${entry.shot}-${width}-skeleton.png`, fullPage: false });
      await expect(region).toBeHidden({ timeout: 15_000 });
      const after = await boxes(page.locator(".admin-content"));
      assertStable(before, after);
      if (saveShot) await page.screenshot({ path: `e2e/shots/${entry.shot}-${width}-loaded.png`, fullPage: false });
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Search pages and actions" }).first().click();
  await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible();
  await expect(page.locator("[data-skeleton='command-results']")).toHaveCount(0);
});
