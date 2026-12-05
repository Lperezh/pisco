// SPDX-License-Identifier: GPL-2.0-or-later
import { Route } from "effect/ui";

// The store's pages on the web. Only Home is built in S0; the others say so until their step (PLAN.md) lands.
export const StoreRoute = Route.union({
  Home: Route.make("/"),
  Apps: Route.make("/apps"),
  Check: Route.make("/check"),
  Get: Route.make("/get"),
  NotFound: Route.make("/*"),
});

export type StoreRoute = typeof StoreRoute.Type;
