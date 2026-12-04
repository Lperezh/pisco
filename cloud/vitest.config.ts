// SPDX-License-Identifier: GPL-2.0-or-later
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/*/test/**/*.test.ts"],
    exclude: ["**/node_modules/**", "apps/site/test/smoke.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
