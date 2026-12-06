// SPDX-License-Identifier: GPL-2.0-or-later
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import type { CatalogueApp } from "../src/catalogue/app.ts";
import { NoSuchApp } from "../src/catalogue/Catalogue.ts";
import { AppPageNoDeps } from "../src/pages/AppPage.ts";
import { cow, kernel, maze, paint, pyramid } from "./fixture.ts";

const open = (app: CatalogueApp) =>
  Effect.map(HtmlScene.make(AppPageNoDeps, { name: app.name }), (s) => s.loaded("app", app));

const heading = (name: string) => HtmlLocator.role("heading", { name });
const link = (name: string) => HtmlLocator.role("link", { name });

describe("AppPage", () => {
  it.effect("an app that runs here: its start opens the player, with the catalogue's megabytes", () =>
    Effect.gen(function* () {
      const s = yield* open(maze);
      s.expect(link("Play Maze"))
        .toHaveAttributes({ href: "/play/1.0.0/?app=maze&needs=webgpu", rel: "external" })
        .expect(heading("Play it here"))
        .toExist()
        .expect(Locator.text("Sent compressed, the download is 11 MB."))
        .toExist()
        .expect(HtmlLocator.role("img", { name: "Maze, running in PISCO" }))
        .toHaveAttribute("src", "/media/maze/1.0.0/poster.png")
        .expect(HtmlLocator.role("meter"))
        .toHaveCount(2);
    }),
  );

  it.effect("a number the catalogue does not have is not on the page", () =>
    Effect.gen(function* () {
      const s = yield* open(cow);
      s.expect(link("Run Cow")).toExist().expect(Locator.text("Download")).toBeAbsent();
    }),
  );

  it.effect("published, but not on this site: there is nothing to start", () =>
    Effect.gen(function* () {
      const s = yield* open({ ...cow, play: null });
      s.expect(link("Run Cow")).toBeAbsent();
    }),
  );

  it.effect("a free download: whose it is, its size, and how long it takes to build", () =>
    Effect.gen(function* () {
      const s = yield* open(paint);
      s.expect(heading("Free from The School"))
        .toExist()
        .expect(Locator.text("58 MB"))
        .toExist()
        .expect(Locator.text("~12 min"))
        .toExist()
        .expect(link("at school.example"))
        .toHaveAttribute("href", "https://school.example/paint")
        .expect(link("Play Paint"))
        .toBeAbsent();
    }),
  );

  it.effect("your copy: the file it needs and where a person has it from", () =>
    Effect.gen(function* () {
      const s = yield* open(pyramid);
      s.expect(heading("Needs your copy"))
        .toExist()
        .expect(Locator.text("Your dump of the cartridge."))
        .toExist()
        .expect(link("Atari 2600"))
        .toHaveAttribute("href", "/apps?system=a2600");
    }),
  );

  it.effect("not ready: says so, and nobody has checked it", () =>
    Effect.gen(function* () {
      const s = yield* open(kernel);
      s.expect(heading("Not ready for everyone yet"))
        .toExist()
        .expect(heading("What it can do"))
        .toBeAbsent()
        .expect(Locator.text("Nobody has checked it yet."))
        .toExist()
        .expect(HtmlLocator.role("meter"))
        .toBeAbsent();
    }),
  );

  it.effect("a name the catalogue does not have", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(AppPageNoDeps, { name: "gone" });
      s.loadFailed("app", new NoSuchApp({ name: "gone" }))
        .expect(heading("Nothing at this address"))
        .toExist();
    }),
  );
});
