import { defineConfig } from "vite-plus";

export default defineConfig({
  // Raw user data must stay byte-for-byte as given; generated files are written by their script.
  fmt: { ignorePatterns: ["docs/raw/**", "packages/plan/data/usda.generated.json"] },
  lint: { options: { typeAware: true, typeCheck: true } },
  test: { include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.ts"] },
});
