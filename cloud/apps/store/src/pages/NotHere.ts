// SPDX-License-Identifier: GPL-2.0-or-later
// An address the store does not know, and a catalogue it cannot read.
import type { Html } from "effect/ui/html";
import { StoreRoute } from "../routes.ts";

export const NotFound = <M>(h: Html.H<M>) =>
  h.section
    .class("section")
    .children(
      h.h1.class("t-title").children("Nothing at this address"),
      h.p.class("t-lede").children(h.a.attr("href", StoreRoute.Home.href()).children("Back to the home page")),
    );

export const Unreadable = <M>(h: Html.H<M>) =>
  h.p.class("empty").attr("role", "alert").children("The catalogue could not be read. Reload the page to try again.");
