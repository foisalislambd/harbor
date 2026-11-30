import { defineConfig, devices } from "@playwright/test";

const port = 8787;
const baseURL = process.env.HARBOR_URL ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 180_000,
  fullyParallel: false,
  workers: 1,
  use: { ...devices["Desktop Chrome"], baseURL, reducedMotion: "reduce" },
  webServer: process.env.HARBOR_URL
    ? undefined
    : {
        command: "rm -rf /tmp/harbor-e2e && npm run build && cd ../server && go run ./cmd/harbor serve -addr 127.0.0.1:8787 -data /tmp/harbor-e2e -panel ../panel/dist",
        url: baseURL,
        reuseExistingServer: false,
        timeout: 180_000,
      },
});
