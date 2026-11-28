---
date: 2026-11-28
read:
  turso: https://github.com/tursodatabase/turso v0.8.4 (72eafab): cli/sync_server.rs, sync/engine/src (database_sync_operations.rs, database_replay_generator.rs)
  libsql: https://github.com/tursodatabase/libsql a1d031c (2026-11-07): libsql-server/src/http/user/mod.rs
  npm: "@tursodatabase/sync 0.8.4, @tursodatabase/sync-wasm 0.8.4, agentfs-sdk 0.6.4"
status: in this pull request (web/state.mjs, web/run-node.mjs, web/browser/state.js, tools/setup-turso.sh, tests/sync.sh)
---

# A machine's state file on several devices: Turso's sync, its conflicts, and branches

S0 ([state-as-a-file.md](state-as-a-file.md)) made a running machine one AgentFS file and wired Turso's cloud replicas
without running them. This page runs them, against a sync server on this machine, and reports what broke and what the
file's format became so that two devices can both go on from one snapshot.

## Short answer

- **A sync server runs here without credentials**: `tursodb --sync-server`, Turso's own CLI (0.8.4), speaks the
  protocol `@tursodatabase/sync` and `sync-wasm` use. `tools/setup-turso.sh` installs its release binary into
  `out/tools/tursodb`. The cloud itself was not used: none was at hand.
- **S0's sync could not have worked.** agentfs-sdk calls `db.prepare(sql)` and uses the statement it returns; the sync
  builds' `prepare` returns a promise. `forAgentFS(db)` (web/state.mjs) gives the SDK the local statement.
- **Sync resolves a conflict by the last push, row by row, silently.** A push replays each changed row on the server
  as an upsert by its primary key. AgentFS numbers its inodes, directory entries and log rows by `AUTOINCREMENT`, so
  two replicas that go on from one file give their new rows the same numbers. With S0's format, device B's push
  overwrote device A's second snapshot: its manifest and its three new chunk files were gone from both files.
- **The format now numbers every row by what it is**: a file's inode and directory entry by the hash of its path (the
  same chunk on two devices is the same row, written alike), a log row at random. Two devices' snapshots from one
  parent are two branches, both kept. The snapshots are a tree by their parents; its leaves are the branches.
- **Only what changed moves.** A second snapshot with 3 of 64 chunks changed pushed 59 KiB (the first: 987 KiB), and
  the other replica's pull fetched 108 KiB.

## The server

| Server | Push (`POST /v2/pipeline`, Hrana JSON) | Pull (`POST /pull-updates`, protobuf) | Here |
|---|---|---|---|
| `tursodb --sync-server <addr> [<db>]` (Turso 0.8.4) | yes | yes: pages of the WAL, or MVCC's logical log | used |
| `tursodb --sync-server <addr> --sync-dir <dir>` | the same, one database per name: `<url>/db/<name>` | yes | used by `tests/run.sh sync` |
| sqld / libsql-server (what `turso dev` runs) | `/v2/pipeline` is there | no `/pull-updates` route | cannot serve a pull |
| Turso's cloud | yes (the SDKs are made for it) | yes | not checked: it needs a database URL and a token |

- **tursodb's server** has no authentication, answers every origin (`Access-Control-Allow-Origin: *`, so the page may
  push to it), and serves one request at a time, each on its own connection.
- **Its release binary needs glibc 2.35** for one symbol, `hypot` (2.35 gave it a new version). Amazon Linux 2023 has
  2.34, so `tools/setup-turso.sh` rewrites that one version need to `GLIBC_2.2.5`, the old `hypot`, in the binary's
  `.gnu.version_r`. Building from source was not needed.

```sh
tools/setup-turso.sh                                     # out/tools/tursodb (sha256 pinned)
out/tools/tursodb --sync-server 127.0.0.1:8571 out/states/remote.db &
SW_STATE=out/states/a.db SW_STATE_URL=http://127.0.0.1:8571 target/release/pisco run out/images/linux   # device a
SW_STATE=out/states/b.db SW_STATE_URL=http://127.0.0.1:8571 target/release/pisco run out/images/linux   # device b goes on
# the page: ...index.html?image=/files/0/&turso=http://127.0.0.1:8571
```

## The protocol, as the client speaks it

- **A replica** is the database file and, beside it, `-wal`, `-info` (the client's id and the server revision it has),
  `-changes` and `-wal-revert`. `connect({ path, url })` bootstraps from the server when the replica is new.
- **A push** reads the client's change log (CDC, every row written since the last push) and sends one Hrana pipeline:
  `BEGIN IMMEDIATE`, then each change as a statement. An insert becomes `INSERT INTO t(cols) VALUES (...) ON
  CONFLICT(pk) DO UPDATE SET` every column, then `UPDATE ... WHERE pk` and `DELETE ... WHERE pk` as they were, then
  the client's high-water mark in `turso_sync_last_change_id`, then `COMMIT`. Blobs travel as base64 in JSON.
- **A pull** asks `/pull-updates` for what changed since its revision and gets whole 4 KiB pages of the server's
  database (a page-mode server, as here). The replica's own unpushed changes are then replayed on top of them.
- **Its options** include `transform`, a callback that can rewrite or skip each row before it is pushed, which could
  turn a conflict into an error or a merge. It is not used here: the format avoids the conflicts instead.

## What breaks, and what the format became

Two replicas of one database in Node (tests/sync.mjs). Both go on from the same snapshot, each changes other chunks,
snapshots, pushes and pulls:

| Rows | S0's format | Now |
|---|---|---|
| `fs_inode`, `fs_data` of a new chunk file | the same `ino` on both devices; the second push replaced the first's inode and its data | `ino` = 2^52 + the first 52 bits of sha256(path): the same chunk is the same row, other chunks other rows |
| `fs_dentry` of a new file | the same `id`; the second push renamed the first's entry to its own file | `id` = the inode's number |
| a snapshot's manifest | lost (A's: its inode and entry taken by B's) | its own path, its own rows |
| `tool_calls` | the same `id`; one of the three snapshots' rows lost | a random `id` in [2^52, 2^53) |
| kv `machine:head` | the last push wins | kept, as the last snapshot taken; each device has `machine:head:<device>` |

- **The numbers** are in [2^52, 2^53): above what AgentFS gives itself (sqlite's `AUTOINCREMENT` takes the largest
  number used plus one), and exact as JavaScript numbers, which agentfs-sdk reads them as. A path whose number is
  taken by another file gets the next hash (`path#1`, ...). AgentFS's CLI reads such a file: `agentfs fs <file> ls`,
  `cat` of a manifest and `timeline` work.
- **The snapshots are a tree**, and a snapshot's `parent` is now the snapshot the run went on from (S0 took the head
  of the file, even after going back to another). `listBranches` lists the leaves, the newest first, each with the
  devices whose head it is and where it parts from the newest. A run goes on from the newest branch; Node's
  `SW_SNAPSHOT_AT=<id>` and the page's `&at=` pick another, and Node lists the branches when there are several.
  "Newest" is by the snapshot's `created` time, so it trusts the devices' clocks.
- **The first push of a file that is not a replica** replaces it: `connect` bootstraps from the server's database. So
  Node moves such a file aside (`<file>.local.db`) and imports its snapshots into the new replica (`importState`).
  The page gives a replica its own name in OPFS (`pisco-<name>.<the URL's hash>.db`), and its plain file stays as it
  was. S0's files stay readable as they are: they are read through directory entries, whatever their numbers.
- **`SW_STATE_DEVICE`** names the device in the file; by default it is this machine's name and a hash of the file's
  path, so two replicas on one machine are two devices. The page keeps a random `page-<hex>` in its localStorage.

## Measured

Synthetic memory (tests/sync.mjs: 64 chunks of 64 KiB, each a quarter random nibbles and the rest zeros, which gzip
to about 9 KiB, as a kernel's do), one server on this machine:

| | Data | Sent | Received |
|---|---|---|---|
| first snapshot, pushed | 64 chunks, 562 KiB gzipped | 987 KiB | |
| the other replica's first pull (its bootstrap) | | | 761 KiB |
| second snapshot, 3 chunks changed | 26 KiB gzipped | 59 KiB | |
| the other replica's pull | | | 108 KiB |
| the page (headless Chrome): its bootstrap, then a snapshot with 2 chunks changed | | 47 KiB | 1103 KiB |

- **The second push**, statement by statement: 11 `fs_data` rows (48 KiB: the 3 chunk files of 3 rows each and the
  manifest's 2), 4 inodes and 4 directory entries (7 KiB), 2 kv rows, 1 log row, and an `UPDATE` of one inode's
  `atime` (agentfs-sdk's `readFile` writes it, so every file read is a row to push).
- **A push costs about 1.75 times the data**: base64 (4/3), and each row's statement and column names in JSON.
- **A pull costs about 4 times the data**: it fetches whole pages, the B-tree pages the new rows went into.

## What was not done

- **Turso's cloud** was not checked; the same code takes its `libsql://` URL and `SW_STATE_TOKEN`.
- **Old chunks are never deleted**, and every device pulls every snapshot of the file (sync's partial bootstrap is
  experimental and was not tried).
- **A restore moves a device's head locally**; it reaches the server with the device's next snapshot.
- **Snapshots are not merged**: two branches are two memories, and a host picks one.
