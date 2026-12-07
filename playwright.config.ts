import { defineConfig, devices } from "@playwright/test";

/** Browser checks on the production build (`pnpm e2e`): desktop, phones and a tablet, WebKit for iOS. */
const PORT = 5195;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: true,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${PORT}/` },
  webServer: {
    command: `pnpm build && pnpm -C apps/planner exec vp preview --port ${PORT} --host 127.0.0.1 --strictPort`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    // A mouse on a wide screen: the features, not the touch sizes (mobile.spec).
    {
      name: "desktop",
      use: { browserName: "chromium", viewport: { width: 1280, height: 900 } },
      testIgnore: /mobile\.spec/,
    },
    {
      name: "phone-360",
      use: {
        browserName: "chromium",
        viewport: { width: 360, height: 740 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    { name: "iphone-390", use: { ...devices["iPhone 13"] } },
    { name: "iphone-390-landscape", use: { ...devices["iPhone 13 landscape"] } },
    {
      name: "phone-430-dark",
      use: {
        browserName: "chromium",
        viewport: { width: 430, height: 932 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        colorScheme: "dark",
      },
    },
    { name: "tablet-768", use: { ...devices["iPad Mini"] } },
  ],
});
