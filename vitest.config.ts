import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["packages/*/test/**/*.test.ts", "benchmarks/test/**/*.test.ts", "apps/web/test/**/*.test.tsx"],
  },
});
