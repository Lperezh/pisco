// SPDX-License-Identifier: GPL-2.0-or-later
// What a machine's state file holds (web/state.mjs): node tools/state.mjs <file> [--json] (pisco state <file>).
// Its image, its size, and its snapshots as a tree by their parents: when, by which host, how much memory, which one
// is the head (where SW_STATE goes on from), and the id SW_SNAPSHOT_AT (pisco run --at) takes.
import fs from 'node:fs'; import path from 'node:path';
import { listSnapshots, readJSON, snapshotTree, useBuffer } from '../web/state.mjs';
const [file, ...opts] = process.argv.slice(2);
if (!file) { console.error('usage: node tools/state.mjs <state file> [--json]'); process.exit(2); }
if (!fs.existsSync(file)) { console.error(`${file}: no such file`); process.exit(1); }
const npm = process.env.PISCO_NPM || new URL('../out/npm/node_modules/', import.meta.url).href;
const sdk = await import(npm + 'agentfs-sdk/dist/index_node.js').catch(() => { console.error('no AgentFS SDK in out/npm (tools/setup-agentfs.sh)'); process.exit(1); });
useBuffer((u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.length));
const size = ['', '-wal'].reduce((n, x) => n + (fs.existsSync(file + x) ? fs.statSync(file + x).size : 0), 0);
const afs = await sdk.AgentFS.open({ path: path.resolve(file) });
const image = await readJSON(afs, '/machine/image.json'), list = await listSnapshots(afs), head = await afs.kv.get('machine:head');
await afs.close?.();
if (opts.includes('--json')) { console.log(JSON.stringify({ file, size, image, head, snapshots: list }, null, 1)); process.exit(0); }
const MiB = (n) => `${(n / 1048576).toFixed(1)} MiB`;
console.log(`${file}: ${MiB(size)}, ${image ? `the state of ${image.name || 'an image'} (${image.digest})` : 'no image yet'}, ${list.length} snapshot${list.length === 1 ? '' : 's'}`);
for (const [s, depth] of snapshotTree(list))
  console.log(`${s.id === head ? '*' : ' '} ${'  '.repeat(depth)}${s.parent ? '└ ' : '● '}${s.id}  ${s.created.replace('T', ' ').replace(/\..*/, '')} UTC  ${s.host}  ${MiB(s.chunks * 65536)} of memory${s.note ? `  ${s.note}` : ''}`);
if (head) console.log(`* the head: pisco run <image> --state ${file} goes on from it (--at <id>: another; --fresh: boot)`);
