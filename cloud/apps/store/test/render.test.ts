// SPDX-License-Identifier: GPL-2.0-or-later
// What a person with scripts off gets: the prerendered HTML alone.
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlServer } from "effect/ui/html";
import { App } from "../src/App.ts";
import { StoreRoute } from "../src/routes.ts";

const render = (route: StoreRoute) =>
  HtmlServer.renderToHtml(App, { route }, { static: true }).pipe(
    Effect.provide(Router.memory({ routes: StoreRoute, url: StoreRoute.print(route) })),
  );

describe("the prerendered page", () => {
  it.effect("has the bar's links, the page's words and its title, with no script", () =>
    Effect.gen(function* () {
      const page = yield* render(StoreRoute.Home());
      assert.include(page.html, '<a href="/apps">Apps</a>');
      assert.include(page.html, '<a href="/" aria-current="page">Home</a>');
      assert.include(page.html, "Run anything, anywhere.");
      assert.include(page.head, "<title data-eui>PISCO: run anything, anywhere</title>");
      assert.include(page.htmlAttributes, 'lang="en"');
    }),
  );

  it.effect("a page not built yet says so, under its own title", () =>
    Effect.gen(function* () {
      const page = yield* render(StoreRoute.Check());
      assert.include(page.html, "This page is not here yet.");
      assert.include(page.head, "Do you have the file? · PISCO");
    }),
  );
});
