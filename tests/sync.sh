#!/bin/bash
# SPDX-License-Identifier: GPL-2.0-or-later
# tests/run.sh sync: a machine's state file on several devices through a Turso sync server on this machine
# (out/tools/tursodb --sync-server: tools/setup-turso.sh; docs/research/state-sync.md). On a fresh database:
# tests/sync.mjs (two replicas in Node: what a push carries, two branches from one snapshot, an S0 file imported);
# then the test kernel (fixtures/microvm-hello) snapshotted by one device with SW_STATE_URL and gone on from by another
# to its end, and a branch made from the same snapshot listed by the next run; then the page's replica in headless
# Chrome (tests/sync-page.mjs), when Chrome is there.
set -uo pipefail
root=$(cd "$(dirname "$0")/.." && pwd); cd "$root"
d=out/sync-test; rm -rf $d; mkdir -p $d
fail() { echo "$*"; exit 1; }
port=$((8600 + RANDOM % 300))
mkdir -p $d/server; out/tools/tursodb --sync-server 127.0.0.1:$port --sync-dir $d/server > $d/server.log 2>&1 < /dev/null & server=$!
trap 'kill $server 2>/dev/null' EXIT
for i in $(seq 50); do (exec 3<> /dev/tcp/127.0.0.1/$port) 2> /dev/null && break; sleep 0.1; done
url=http://127.0.0.1:$port/db   # (a database for each part: $url/<name>)

timeout 300 node tests/sync.mjs $d/two $url/two > $d/two.txt 2>&1 || fail "$(grep FAIL $d/two.txt || tail -3 $d/two.txt) ($d/two.txt)"
grep -v '^ok$' $d/two.txt

# ---- the test kernel: device a snapshots it, device b goes on from the server's copy ----
h=${HELLO:-out/microvm-hello}
if [ -x "$h/hello" ] || fixtures/microvm-hello/build.sh $h > $d/hello-build.log 2>&1; then
  [ -f $h/wasm/app.wasm ] || tools/build-app.sh $h/hello $h/wasm > $d/hello-lift.log 2>&1 || fail "the test kernel did not build ($d/hello-lift.log)"
  run() { SW_STATE_URL=$url/hello timeout 120 node web/run-node.mjs $h/wasm/app.wasm $h/hello; }
  SW_STATE=$d/a.db SW_STATE_DEVICE=a SW_SNAPSHOT_ON="task A: first run" run > $d/a.txt 2>&1
  grep -q '^pisco: pushed to ' $d/a.txt || fail "device a pushed no snapshot ($d/a.txt)"
  SW_STATE=$d/b.db SW_STATE_DEVICE=b run > $d/b.txt 2> $d/b.err
  grep -q '^pisco: snapshot .* chunks read' $d/b.err || fail "device b did not go on from a's snapshot ($d/b.err)"
  cmp -s <(tr -d '\r' < $d/b.txt) fixtures/microvm-hello/expected.txt || fail "device b, gone on from a's snapshot, printed otherwise ($d/b.txt)"
  first=$(sed -n 's/^pisco: snapshot \([0-9T]*-[0-9a-f]*\): .*/\1/p' $d/a.txt)
  # two branches from that snapshot: b goes on from it and snapshots later, then a goes on from it too (SW_SNAPSHOT_AT)
  SW_STATE=$d/b.db SW_STATE_DEVICE=b SW_SNAPSHOT_AT=$first SW_SNAPSHOT_ON="user: hello" run > $d/b2.txt 2>&1
  SW_STATE=$d/a.db SW_STATE_DEVICE=a SW_SNAPSHOT_AT=$first SW_SNAPSHOT_ON="user: hello" run > $d/a2.txt 2>&1
  SW_STATE=$d/c.db SW_STATE_DEVICE=c run > $d/c.txt 2> $d/c.err
  grep -q 'has 2 branches' $d/c.err || fail "a third device does not see the two branches ($d/c.err)"
  [ "$(grep -c "parts at $first" $d/c.err)" = 1 ] || fail "the branches do not part at $first ($d/c.err)"
  sent=$(sed -n 's/^pisco: pushed to .*: \([0-9.]* MiB\) .*/\1/p' $d/a.txt)
  echo "test kernel: snapshotted by device a (pushed $sent), gone on to its end by device b; two branches from it, both listed by device c"
fi

if command -v google-chrome > /dev/null; then
  timeout 200 node tests/sync-page.mjs $d/page $url/two > $d/page.txt 2>&1 || fail "$(grep FAIL $d/page.txt || tail -3 $d/page.txt) ($d/page.txt)"
  cat $d/page.txt
else echo "no google-chrome: the page's replica not checked"; fi
