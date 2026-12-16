import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // The Windows sandbox denies the named pipes used by Vitest's forks pool.
    pool: "threads",
    include: ["tests/**/*.test.ts"],
  },
});
