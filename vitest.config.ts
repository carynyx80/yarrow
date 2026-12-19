import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://cairn:cairn@localhost:5432/cairn_test", SAFE_SETUP_FEE_RAW: "0" }, fileParallelism: false },
});
