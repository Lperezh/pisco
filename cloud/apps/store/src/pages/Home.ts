// SPDX-License-Identifier: GPL-2.0-or-later
// The home page's words, from the mock (docs/design/store/index.html). The Stage and the apps come in S2.
import type { Html } from "effect/ui/html";

export const Home = <M>(h: Html.H<M>) =>
  h.section
    .class("section")
    .attr("aria-labelledby", "home-title")
    .children(
      h.h1.attr("id", "home-title").class("t-display").children("Run anything, anywhere."),
      h.p
        .class("t-lede")
        .children(
          "Programs made for other machines, rebuilt to run in a browser tab: a console game, a Windows game of 2005, ",
          "a Linux program, an Atari cartridge. Nothing to install.",
        ),
    );
