// SPDX-License-Identifier: GPL-2.0-or-later
// The store's root: it holds the route, draws the frame (SiteBar, TabBar, SiteFoot) and picks the page.
import { Schema } from "effect";
import { Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { SiteBar, SiteFoot, TabBar } from "./components/SiteBar.ts";
import { Home } from "./pages/Home.ts";
import { NotFound, NotYet } from "./pages/NotHere.ts";
import { StoreRoute } from "./routes.ts";

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: StoreRoute },
});

const titles: Record<StoreRoute["_tag"], string | null> = {
  Home: null,
  Apps: "Apps",
  Check: "Do you have the file?",
  Get: "Get PISCO",
  NotFound: "Nothing at this address",
};

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: StoreRoute }),
  model: Schema.Struct({ route: StoreRoute }),
  message: AppMessage,
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
  },
  subscriptions: ({ model }) => [
    Router.subscription(StoreRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
  ],
  head: ({ model }) => {
    const title = titles[model.route._tag];

    return [
      HtmlHead.lang("en"),
      Head.title(title === null ? "PISCO: run anything, anywhere" : `${title} · PISCO`),
      HtmlHead.meta({
        name: "description",
        content: "Programs made for other machines, rebuilt to run in your browser.",
      }),
    ];
  },
  view: (h, { route }) =>
    h.div(
      SiteBar(h, route._tag),
      h.main.class("page").children(
        StoreRoute.match(route, {
          Home: () => Home(h),
          Apps: () => NotYet(h, "Apps"),
          Check: () => NotYet(h, "Do you have the file?"),
          Get: () => NotYet(h, "Get PISCO"),
          NotFound: () => NotFound(h),
        }),
      ),
      SiteFoot(h),
      TabBar(h, route._tag),
    ),
});
