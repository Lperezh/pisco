# cloud/: PISCO's site on Cloudflare

One Worker, `pisco-site`, at https://pisco.rccpr.tech, and one R2 bucket, `pisco-files`, declared by the Alchemy stack
`Pisco` (`apps/infra/alchemy.run.ts`). The Worker serves the static pages (`apps/site/public/`) and the bucket's
objects. Until the catalogue's page replaces it (C2), the page at `/` is the "Soon" page that the placeholder stack
`PiscoPlaceholder` showed (`site/soon/`), with its logo, a copy of `docs/img/pisco.png`. Rules for agents: [AGENTS.md](AGENTS.md).

## What it serves

| Path                                                    | From                                                                           | `Cache-Control`                       |
| ------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------- |
| `/files/sha256/<hex>`                                   | the bucket, key as the path                                                    | `public, max-age=31536000, immutable` |
| `/images/<app>/<version>/blobs/sha256/<hex>`            | the bucket                                                                     | `public, max-age=31536000, immutable` |
| `/images/…` (anything else: `index.json`, `drive.json`) | the bucket                                                                     | `public, max-age=60`                  |
| `/play/<version>/`                                      | the bucket, `play/<version>/index.html`; `/play/<version>` is sent there (301) | `public, max-age=60`                  |
| `/play/…`, `/media/…`                                   | the bucket                                                                     | `public, max-age=60`                  |
| anything else                                           | the static pages                                                               | Cloudflare's assets' own              |

Every response, errors included, carries `Cross-Origin-Opener-Policy: same-origin`,
`Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: same-origin` and
`X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`: a page of this origin is cross-origin isolated, and the player can sit in an iframe
of the same origin. Only `GET` and `HEAD` are answered (405 otherwise). A path segment must start with a letter or a
digit and use only `A-Z a-z 0-9 . _ ~ + -`; anything else under the four roots is a 404.

**Ranges.** One range per request (`bytes=a-b`, `bytes=a-`, `bytes=-n`): 206 with `Content-Range`. A range that starts
past the end is 416 with `Content-Range: bytes */<size>`. Several ranges, or a malformed header, are answered whole
(200), as RFC 9110 allows. A ranged response is never compressed.

**Compression.** The bucket keeps a gzip copy of an object beside it, under `gzip/<key>`, when compressing saves at
least a tenth and the object is at least 1 KiB (always, for an object that is not content-addressed, so that a stale
copy is never left behind). The Worker sends it, with `Content-Encoding: gzip`, when the client's own
`Accept-Encoding` takes gzip (read from `request.cf.clientAcceptEncoding`: Cloudflare's edge rewrites the header a
Worker sees to `br, gzip`). `Content-Length` is then the compressed size; the size of the file itself is in
`drive.json`. Responses carry `Vary: Accept-Encoding` and their own `ETag`; a matching `If-None-Match` gets 304.

**Content types** come from the file's extension; a blob of an image without one is `application/wasm` if it starts
with wasm's magic, `application/json` if it parses as JSON, `application/octet-stream` otherwise. Files under
`/files/` are `application/octet-stream`.

## Putting files in the bucket

`pnpm put <tree> [--bucket pisco-files]` puts a folder laid out as the site serves it (`images/`, `files/`, `play/`,
`media/`: what `tools/web-export.mjs` writes) through Cloudflare's API. Content-addressed objects already there are
skipped, and one whose content's sha256 is not its name is refused. Content-addressed objects go first, the rest
after, so an `index.json` never names a blob that is not there yet. It reads `CLOUDFLARE_API_TOKEN` (R2 write) and
`CLOUDFLARE_ACCOUNT_ID`.

## Deploying

`.github/workflows/cloud.yml` does it: a pull request that touches `cloud/` gets a plan (read-only); a push to `main`
deploys `prod`, puts the smoke test's file and runs the smoke test, one deploy at a time (the concurrency group
`site-deploy`). The deploy runs only while the repository variable `PISCO_CLOUD_DEPLOY` is `true`; until the
switch-over from the placeholder (the stack `PiscoPlaceholder`, `site.yml`) it is unset and merging deploys nothing.
The secrets are `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

By hand, from `cloud/`, with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set (the token needs Workers Scripts, Workers
R2 Storage, Workers Routes / custom domains on `rccpr.tech`, and DNS on `rccpr.tech`):

```sh
pnpm install --frozen-lockfile
CI=true pnpm infra:plan --stage prod     # must show only: [Files] create (pisco-files), [Site] create (pisco-site)
pnpm infra:deploy --stage prod           # the domain pisco.rccpr.tech must be free (the placeholder destroyed first)
pnpm smoke:seed                          # puts the smoke test's one file (324 KB) in pisco-files
pnpm smoke                               # checks https://pisco.rccpr.tech (PISCO_SITE=<url> for another)
```

State lives in the Worker `alchemy-state-store-pisco`, never the account's shared store.

## Developing

`pnpm check` (types, lint, format), `pnpm test` (the Worker in miniflare, the uploader, the rules), `pnpm test:rules`
(anti-slop's own rule tests). The git hooks (`lefthook.yml` at the repository's root) run `pnpm check` before a commit
and `pnpm test` before a push, only when a file under `cloud/` changed; `.github/workflows/cloud.yml` runs the same.
