---
name: uncomplect
description: Find responsibilities that a design in cloud/ combines, separate them, and enforce the separation through types and checks. Use when asked to simplify, review, or replace a design, "what would Rich Hickey do", "optimize for deletion", or "define this error out of existence".
---

# Uncomplect

Uncomplect means separating responsibilities that change together today but need not. Keep the behaviour that tests
or measurements prove. Replace structure that braids unrelated jobs. Make the separation hold under the next change.

Rich Hickey's _Simple Made Easy_ (2011) separates simple from familiar. Greg Young's _The Art of Destroying
Software_ argues for programs small enough to replace: optimise for deletion.

## Read first

Read `cloud/AGENTS.md`, the design's source and tests, and what was measured. Check Effect and Alchemy APIs against
the pinned sources in `node_modules`. Every recommendation names its source file, the behaviour kept, the complexity
removed, and the check that holds it.

## Terms used here

- **Effect**: the library for work with typed failures and required services.
- **Service**: a named interface for one job (`Context.Service`); a **Layer** builds it and supplies its dependencies.
- **Schema**: accepted values, giving TypeScript types and runtime checks.
- **Stack**: the Alchemy program that declares the resources (`apps/infra/alchemy.run.ts`).
- **Binding**: what gives the Worker a resource (`env.BUCKET`, `env.ASSETS`).
- **Fence**: types, lint rules, tests and hooks that refuse a prohibited change.

## Braids to look for here

### HTTP policy inside the handler

- Look for path rules, cache lifetimes or header lists decided inside `fetch`.
- Keep them pure and apart: `apps/site/src/paths.ts` (which path is which object, which lifetime),
  `negotiate.ts` (encodings, ranges), `respond.ts` (the isolation headers every response carries).
- `apps/site/test/negotiate.test.ts` holds the pure rules; `site.test.ts` holds what a client sees.

### A provider's API in a caller

- Look for Cloudflare API calls outside `apps/site/scripts/store.ts`.
- Call the `Store` service. A second implementation (`localStore` in the tests) is what proves the interface.
- **No fence yet**; candidate: a lint rule restricting `api.cloudflare.com` to `store.ts`.

### Infrastructure in runtime code

- Look for imports of `apps/infra` from the Worker or the scripts. The Worker imports nothing of Alchemy.
- **No fence yet**; candidate: `import/no-restricted-paths` from `apps/site/**` to `apps/infra/**`.

### Unchecked external input

- Look for `JSON.parse`, `as`, or `unknown` carrying an API's or a file's content into logic.
- Decode at the boundary with Schema (the R2 listing in `store.ts`). Guards come from `Predicate`, never hand-written.

### A crash folded into an outcome

- Look for a catch that turns a broken run into a normal result (an upload error reported as "already there").
- Keep expected outcomes in the error channel's declared types; let defects propagate.

### A service that hides nothing

- Look for a `Context.Service` with one implementation, no dependencies and no test double.
- Use a plain function instead. `putTree` is a function; `Store` is a service because it has two implementations.

## Enforce the separation

Use the strongest check available: types and APIs first, then lint and behaviour tests, then a rule in
`cloud/AGENTS.md`. Add the rule before cleaning up the pattern, and plant a bug before trusting a new test. Mark
what is missing **No fence yet**; do not present a candidate as a shipped rule.

## Output

Lead with `More complicated locally, simpler overall` or `More machinery, no net simplification`. For each braid:
its source, the behaviour kept, the smallest interface, what is deleted, the check that holds it. Say what becomes
impossible, what becomes obvious, and what disappears.
