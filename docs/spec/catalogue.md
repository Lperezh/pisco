# The catalogue

The catalogue is the list of apps a person can install, and what is known of each: what it needs, how far it is
checked, what its image is made of. It is one file, `index.json`, beside a page, `index.html`, both written by
`tools/catalogue.mjs` from the official recipes, the listed sources ([distribution.md](distribution.md#listed-sources))
and the files named below. `pisco search` reads `index.json` when it has no checkout; a store reads it to draw its
pages. Its JSON Schema is [catalogue.schema.json](catalogue.schema.json).

## Where

| Address | For | Written |
|---|---|---|
| `https://pisco.rccpr.tech/catalogue/index.json` (and `index.html`) | `pisco` after 0.2.x (`catalogue` in `packaging/registry.toml`), the store | by `.github/workflows/catalogue.yml` into `out/site/catalogue/`, uploaded by the site's deployment |
| `https://yhozen.github.io/pisco/catalogue/index.json` | `pisco` 0.2.x, whose kits name it | **frozen**: the file `pisco` 0.2.0's release left there. Nothing writes it again; it lists 0.2.0's images, which are the ones 0.2.x runs |

`PISCO_CATALOGUE` gives `pisco` another URL or a file. `tools/catalogue.mjs --out <dir>` writes the two files into
`<dir>`; the site's folder is `out/site/`, laid out as the site is (`catalogue/` today).

## `index.json`, schema 1

A reader must refuse a `schema` it does not know, and must ignore a field it does not know: fields are added within
schema 1, and none is removed or changes its meaning. `pisco` 0.2.0 reads `schema`, and each app's `name`,
`display_name`, `base` and `install`.

| Field | Means |
|---|---|
| `schema` | 1 |
| `pisco` | the version of the `pisco` that wrote it; the images it names are that version's |
| `images` | where the official images are (`<images>/<app>:<pisco>`) |
| `apps` | one entry per app, below |

Each app:

<!-- catalogue-app -->
| Field | Means |
|---|---|
| `name` | the name `pisco install` takes: `<app>`, or `@<ns>/<app>` for a listed source's |
| `app` | the recipe's `name` |
| `source` | `official`, or `git:<url>@<commit>` for a listed source's |
| `display_name` | the recipe's `[about] display_name`, or null |
| `version` | the recipe's `[about] version`, or null |
| `base` | the recipe's `from` |
| `platform` | the base's platform |
| `needs` | how it is installed: `pull` (the official image), `publisher` (its files fetched from their publisher, built on the person's machine), `yours` (the person's own files), `checkout` (built only in a checkout of the repository) |
| `image` | for `pull`: the image's reference; null otherwise |
| `unpublished` | why an app whose inputs are all `built_by` is not published (`packaging/registry.toml`), or null |
| `level` | how far it is checked ([status.md](../status.md#levels)), or null |
| `inputs` | each input: `id`, `kind` (`file`, `folder`), `file`, `how` (`built`, `publisher`, `yours`), `sha256` (a list, or null), `unpinned`, `url` (a list), `size`, `where` |
| `install` | the command that installs it, or null |
| `parts` | added: what its image holds, for an app made from this repository's sources ([below](#parts)) |
| `licences` | added: its parts' licences as one SPDX expression |
<!-- /catalogue-app -->

`tests/catalogue.mjs` (`tests/run.sh spec`) checks that what `tools/catalogue.mjs` writes is what the schema says,
the schema lists every field above and no other (`additionalProperties` is false, so that the writer is checked),
and `pisco search` reads the file.

## Parts

An official image made from this repository's sources gives out other people's programs as binaries: busybox and
bash in neofetch's, perl in cowsay's, doomgeneric and Freedoom in Doom's, and musl in every Linux program. Each is
named once in `parts.toml`, at the root of the repository, with its licence and where its exact source is:

| Key of `[parts.<id>]` | Means |
|---|---|
| `title`, `version`, `home`, `what` | the part, its version, its project's page, and its place in the app in one line |
| `licence` | an SPDX licence expression |
| `url` and `sha256` | the archive of its source, as the build fetches and checks it |
| `git` and `commit` (or `tag`) | its source's repository and the commit (or tag) the build takes |
| `ours = true` and `path` | this repository's own files, at the release's tag (`v<version>`) |
| `unpinned` | why no build pins it (Rust's core library: rustup's stable toolchain) |
| `pinned_in` | the file that pins it: a build script, or `packaging/toolchain.lock` (`toolchain`: its table there) |

`[apps.<app>]` lists an app's `parts`, the `scripts` that make its inputs, and `not_in_image`: parts its scripts
fetch that its image does not hold. `tests/catalogue.mjs` checks that each part pinned by a file is pinned there
with the same `url` and `sha256` (or `git` and `commit`, or the toolchain's version), and that every URL an app's
scripts fetch, and the scripts they run, is one of its parts': a part's URL changed in a build script and not in
`parts.toml` fails it, and so does a new download.

A publisher of the official images must refuse an app that `parts.toml` does not have, or one of whose parts has
no licence or no source (`tools/publish.sh` does, before it builds anything). The catalogue's entry of such an app
has `parts` (each: `id`, `title`, `version`, `licence`, `home`, `what`, `source`) and `licences`; its image has the
same as OCI's annotations ([image.md](image.md#annotations)).
