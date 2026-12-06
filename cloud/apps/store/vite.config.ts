// SPDX-License-Identifier: GPL-2.0-or-later
import { plugin } from "effect/ui/html/HtmlServerVite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

// The mocks' CSS and the logo live outside this package (docs/), and are read from there, unchanged.
const repository = fileURLToPath(new URL("../../..", import.meta.url));

// In development, what the store does not make itself (the catalogue, the player, the apps' files) comes from a site:
// production, or one of yours (`pnpm dev <tree>` in cloud/, then PISCO_SITE=http://127.0.0.1:8788).
const site = process.env["PISCO_SITE"] ?? "https://pisco.rccpr.tech";

const fromSite = Object.fromEntries(
  ["/catalogue/", "/play/", "/images/", "/files/", "/media/"].map((path) => [
    path,
    { target: site, changeOrigin: true },
  ]),
);

export default defineConfig({
  plugins: [plugin({ entry: "/src/entry.server.ts" })],
  server: { fs: { allow: [repository] }, proxy: fromSite },
  preview: { proxy: fromSite },
});
