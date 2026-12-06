// SPDX-License-Identifier: GPL-2.0-or-later
import { plugin } from "effect/ui/html/HtmlServerVite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";
import { readRelease } from "./src/release/read.ts";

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

// The site's own headers (apps/site/src/respond.ts): an app in its frame shares memory only if the page around it is
// isolated too.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
};

// A build needs the release (the page that installs it would have no line to show); a development server can do without.
const releaseFor = async (command: "build" | "serve") => {
  try {
    return await readRelease();
  } catch (error) {
    if (command === "build") {
      throw error;
    }

    process.stderr.write(`the release of pisco was not read: ${String(error)}\n`);

    return null;
  }
};

export default defineConfig(async ({ command }) => ({
  define: { "import.meta.env.VITE_PISCO_RELEASE": JSON.stringify(JSON.stringify(await releaseFor(command))) },
  plugins: [plugin({ entry: "/src/entry.server.ts" })],
  server: { fs: { allow: [repository] }, headers, proxy: fromSite },
  preview: { headers, proxy: fromSite },
}));
