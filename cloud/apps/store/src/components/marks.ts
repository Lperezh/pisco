// SPDX-License-Identifier: GPL-2.0-or-later
// KindBadge, LevelMeter and the machine's name: the marks a card and an app's page share.
import type { Html } from "effect/ui/html";
import type { CatalogueApp } from "../catalogue/app.ts";
import type { Kind } from "../catalogue/words.ts";
import { KINDS, kindOf, LEVELS, systemOf } from "../catalogue/words.ts";

export const KindMark = <M>(h: Html.H<M>, kind: Kind) =>
  h.span.class("kind").attrs({ "data-kind": kind, title: KINDS[kind].what }).children(KINDS[kind].label);

export const KindBadge = <M>(h: Html.H<M>, app: CatalogueApp) => KindMark(h, kindOf(app));

export const SystemDot = <M>(h: Html.H<M>, app: CatalogueApp) =>
  h.span.class("system").attr("data-system", systemOf(app).id).children(systemOf(app).label);

// How far an app is checked, as three bars. An app nobody has checked has no meter.
export const LevelMeter = <M>(h: Html.H<M>, app: CatalogueApp, size: "small" | "large") => {
  const level = app.checked?.level ?? null;

  if (level === null) {
    return null;
  }

  const { label, rank, what } = LEVELS[level];

  return h.span
    .class("level", size === "large" && "level--lg")
    .attrs({
      "data-level": level,
      role: "meter",
      "aria-valuemin": "0",
      "aria-valuemax": "3",
      "aria-valuenow": `${rank}`,
      "aria-label": `Checked: ${label}`,
      title: what,
    })
    .children(h.span.class("level__track").attr("aria-hidden", "true").children(h.i(), h.i(), h.i()), label);
};
