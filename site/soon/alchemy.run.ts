// SPDX-License-Identifier: GPL-2.0-or-later
// The "Soon" page at pisco.rccpr.tech until the store is deployed (.github/workflows/site.yml). Its own state store:
// the account's default one belongs to other projects. Removed when cloud/'s stack takes the domain.
import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "PiscoPlaceholder",
  { providers: Cloudflare.providers(), state: Cloudflare.state({ workerName: "alchemy-state-store-pisco" }) },
  Effect.gen(function* () {
    const site = yield* Cloudflare.Website.StaticSite("Soon", {
      name: "pisco-soon",
      command: "cp ../../docs/img/pisco.png site/pisco.png",
      outdir: "site",
      domain: "pisco.rccpr.tech",
    });
    return { url: site.url };
  }),
);
