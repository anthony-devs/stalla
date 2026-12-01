import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: { HOLD_RATE_PER_MIN: "100000" },
    // Tests share one database, so run files one after another.
    fileParallelism: false,
  },
});
