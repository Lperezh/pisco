// SPDX-License-Identifier: GPL-2.0-or-later
// The mocks' icons (docs/design/store/store.js, ICON): one stroke weight, drawn in the text's colour, decorative.
import type { Html } from "effect/ui/html";

const icon = <M>(h: Html.H<M>) =>
  h.svg.class("icon").attrs({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.75",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  });

export const SearchIcon = <M>(h: Html.H<M>) =>
  icon(h).children(h.circle.attrs({ cx: "11", cy: "11", r: "7" }), h.path.attr("d", "m20 20-3.5-3.5"));

export const SunIcon = <M>(h: Html.H<M>) =>
  icon(h).children(
    h.circle.attrs({ cx: "12", cy: "12", r: "4" }),
    h.path.attr(
      "d",
      "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
    ),
  );

export const MoonIcon = <M>(h: Html.H<M>) =>
  icon(h).children(h.path.attr("d", "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"));

export const CopyIcon = <M>(h: Html.H<M>) =>
  icon(h).children(
    h.rect.attrs({ x: "9", y: "9", width: "11", height: "11", rx: "2" }),
    h.path.attr("d", "M5 15V5a2 2 0 0 1 2-2h8"),
  );

export const ShareIcon = <M>(h: Html.H<M>) =>
  icon(h).children(
    h.path.attr("d", "M12 15V3M7.5 7.5 12 3l4.5 4.5"),
    h.path.attr("d", "M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"),
  );

export const CheckIcon = <M>(h: Html.H<M>) =>
  icon(h).attr("stroke-width", "2.2").children(h.path.attr("d", "m5 12.5 4.5 4.5L19 7.5"));

export const PlayIcon = <M>(h: Html.H<M>) =>
  h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" }).children(
    h.path.attrs({
      d: "M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z",
      fill: "currentColor",
    }),
  );
