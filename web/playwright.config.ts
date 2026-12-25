import { defineConfig, devices } from "@playwright/test";

// Tested under the sub-folder it is published in: a missing prefix on the data or
// the map worker only shows there.
const base = process.env.BASE_PATH ?? "";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:4174${base}/`, locale: "es-ES", trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `rm -rf .e2e && mkdir -p ".e2e${base}" && cp -r out/. ".e2e${base}/" && python3 -m http.server 4174 -d .e2e`,
    url: `http://localhost:4174${base}/es/`,
    stdout: "ignore",
    stderr: "ignore",
  },
});
