// SPDX-License-Identifier: GPL-2.0-or-later
// Every page is made at build time (vite build prerenders these paths); there is no server of ours behind them.
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";
import { App } from "./App.ts";
import { StoreRoute } from "./routes.ts";

export default layerHttp(App, { routes: StoreRoute, document });

export const prerender = [
  StoreRoute.Home.href(),
  StoreRoute.Apps.href(),
  StoreRoute.Check.href(),
  StoreRoute.Get.href(),
];
