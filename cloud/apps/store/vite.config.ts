// SPDX-License-Identifier: GPL-2.0-or-later
import { plugin } from "effect/ui/html/HtmlServerVite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

// The mocks' CSS and the logo live outside this package (docs/), and are read from there, unchanged.
const repository = fileURLToPath(new URL("../../..", import.meta.url));

export default defineConfig({
  plugins: [plugin({ entry: "/src/entry.server.ts" })],
  server: { fs: { allow: [repository] } },
});
