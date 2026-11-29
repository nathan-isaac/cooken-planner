import { defineConfig } from "vite-plus";

export default defineConfig({
  // Raw user data is the source of truth and must stay byte-for-byte as given.
  fmt: { ignorePatterns: ["docs/raw/**"] },
  lint: { options: { typeAware: true, typeCheck: true } },
  test: { include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.ts"] },
});
