// SPDX-License-Identifier: GPL-2.0-or-later
// A machine's state as one file: an AgentFS database (https://github.com/tursodatabase/agentfs, MIT: a file system, a
// key-value store and a log of calls, in one SQLite file). Either host keeps it: Node in a file of this machine
// (agentfs-sdk on Turso's engine), the page in OPFS (agentfs-sdk on Turso's wasm build), and the same file goes from
// one to the other, or through Turso's cloud. What is in it, all of it readable with AgentFS's own tools:
//
//   /machine/image.json             the image the machine runs (its manifest's digest): a snapshot goes on only in it
//   /machine/snapshots/<id>.json    a snapshot: where the CPU goes on (pc), the memory's size, its chunks by hash (their
//                                   size, `chunk`: 64 KiB in S0's files, which do not say; the chunks of zeros left
//                                   out), the console's last screen, its programs' modules in the order they were
//                                   loaded, which host took it and when, its parent, and whether it was an autosave
//   /machine/chunks/<sha256>        a chunk of memory, gzipped: kept once however many snapshots hold it
//   kv machine:head                 the snapshot to go on from
//   tool_calls                      every snapshot and every restore, by which host
//
// The machine's side (rt/microvm-x64/snapshot.c): all it is is in the module's memory at the points it snapshots at,
// and it marks the pages of its RAM written since the last snapshot, so that the next copies only those chunks.
export const CHUNK_S0 = 65536;   // the chunks of a manifest that does not say
export const CHUNK = 16384;      // a new snapshot's (docs/linux.md#snapshots-smaller-and-in-the-background: why)

const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
let codec = {
  sha256: async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes)),
  gzip: (bytes) => pipe(bytes, new CompressionStream('gzip')),
  gunzip: (bytes) => pipe(bytes, new DecompressionStream('gzip')),
};
// (the stream's writer and reader themselves: through a Blob and a Response it is twice as slow)
async function pipe(bytes, stream) {
  const w = stream.writable.getWriter(); w.write(bytes); w.close();
  const parts = []; let n = 0; for (const r = stream.readable.getReader(); ;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; }
  const out = new Uint8Array(n); let at = 0; for (const b of parts) { out.set(b, at); at += b.length; } return out;
}
// f over a list, so many at a time (thousands of streams at once are slower than a few)
const eachOf = async (list, f, at = 8) => { const out = new Array(list.length); let next = 0; await Promise.all(Array.from({ length: at }, async () => { while (next < list.length) { const i = next++; out[i] = await f(list[i]); } })); return out; };
// (Node's are faster: node:crypto and node:zlib, given by run-node.mjs)
export function useCodec(c) { codec = { ...codec, ...c }; }
export const sha256 = (bytes) => codec.sha256(bytes);

// The machine's side of a snapshot, in the thread the machine runs in: the memory's chunks that are not all zeros,
// copied (synchronously: the machine waits in host_snapshot while this runs). The first snapshot looks at all the
// memory; each after it at what the runtime says may have changed (rt_snapshot_plan: the chunks with a page of RAM
// written since, and the runtime's own memory), the rest being as in the one before (`base`: its seq, or 0 for the
// snapshot this run went on from). full(): the next one looks at all of it again
export function snapshotter(memory, exports, { chunk = CHUNK } = {}) {
  let seq = 0, base = -1;
  return {
    restored(manifestChunk) { base = (manifestChunk || CHUNK_S0) === chunk ? 0 : -1; },
    full() { base = -1; },
    take() {
      const t = performance.now(), ex = exports();
      const plan = ex.rt_snapshot_plan ? ex.rt_snapshot_plan(chunk, base < 0 ? 1 : 0) : 0;
      const buf = memory.buffer, n = buf.byteLength / chunk, chunks = [];
      let map = null;
      if (plan) { map = new Uint8Array(buf, plan, n).slice(); for (let i = 0; i < n; i++) if (map[i] === 2) chunks.push({ index: i, data: new Uint8Array(buf, i * chunk, chunk).slice() }); }
      else {
        const w = new Int32Array(buf), per = chunk / 4;
        for (let i = 0; i < n; i++) { let k = i * per; const e = k + per; while (k < e && w[k] === 0) k++; if (k < e) chunks.push({ index: i, data: new Uint8Array(buf, i * chunk, chunk).slice() }); }
      }
      const ms = performance.now() - t, [r0, r1] = ex.rt_snapshot_ram ? (([a, p]) => [a, a + p * 4096])(new Uint32Array(memory.buffer, ex.rt_snapshot_ram(), 2)) : [0, 0];
      const s = { seq: ++seq, base: map && base >= 0 ? base : -1, pages: buf.byteLength / 65536, chunk, chunks, scanned: map && base >= 0 ? map : null,
        looked: map ? map.reduce((a, v) => a + (v !== 0), 0) : n, ms,
        // (of the chunks copied, how many are the guest's RAM, the rest being the runtime's)
        ram: r0 ? chunks.reduce((a, c) => a + (c.index * chunk >= r0 && c.index * chunk < r1), 0) : null };
      base = s.seq;
      return s;
    },
  };
}
// a snapshot's memory into a new instance's (it grows to the snapshot's size; what the snapshot does not hold is zeros)
export function restoreMemory(memory, pages, chunks, chunk = CHUNK_S0) {
  const have = memory.buffer.byteLength / 65536; if (pages > have) memory.grow(pages - have);
  const u8 = new Uint8Array(memory.buffer); u8.fill(0, 0, have * 65536);   // (what it grew by is zeros already)
  for (const [index, data] of chunks) u8.set(data, index * chunk);
}

const enc = new TextEncoder(), dec = new TextDecoder();
const exists = async (afs, p) => { try { await afs.fs.access(p); return true; } catch { return false; } };
export async function readJSON(afs, p) { try { return JSON.parse(dec.decode(await afs.fs.readFile(p))); } catch { return null; } }
const writeJSON = (afs, p, v) => afs.fs.writeFile(p, toBuffer(enc.encode(JSON.stringify(v, null, 1))));
// a manifest: its list of chunks one to a line (it is most of the manifest), not one number to a line
// (written as the chunks are, in a few statements; read once: a manifest does not change but for its parent, which
// pruneSnapshots writes, so each state's are kept here as read)
const manifests = new WeakMap(), known = (afs) => { if (!manifests.has(afs)) manifests.set(afs, new Map()); return manifests.get(afs); };
async function writeManifest(afs, m, { fresh = true } = {}) {
  const { chunks, ...rest } = m, dir = (await afs.fs.stat('/machine/snapshots')).ino;
  if (!fresh) await afs.fs.unlink(`/machine/snapshots/${m.id}.json`);
  await writeChunkFiles(afs, dir, [[`${m.id}.json`, enc.encode(`${JSON.stringify(rest, null, 1).slice(0, -2)},\n "chunks": [\n${chunks.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n ]\n}`)]]);
  known(afs).set(m.id, m);
}
async function readManifest(afs, id) {
  const k = known(afs); if (k.has(id)) return k.get(id);
  const m = await readJSON(afs, `/machine/snapshots/${id}.json`); if (m) k.set(id, m); return m;
}
let toBuffer = (u8) => u8;   // (Node's SDK wants a Buffer: state.mjs's caller says how to make one, useBuffer)
export function useBuffer(from) { toBuffer = from; }

// The chunks' files, written and read as AgentFS's own rows (the schema of its SPEC.md, as agentfs-sdk writes them: an
// inode, its directory entry, its data in fs_config's chunk_size), with statements prepared once: through the SDK's
// writeFile, each file is some twenty statements, and a snapshot is hundreds of files
const FILE_MODE = 0o100644;
async function chunkDir(afs) {
  try { await afs.fs.mkdir('/machine'); } catch {}
  try { await afs.fs.mkdir('/machine/chunks'); } catch {}
  return (await afs.fs.stat('/machine/chunks')).ino;
}
// (many rows a statement: through Turso's wasm build each statement is a round trip to its worker, and a snapshot
// is thousands of rows. The inodes' numbers are given, after every number AUTOINCREMENT has handed out)
async function insertRows(db, head, row, rows, per = 64) {
  const stmt = new Map();
  for (let i = 0; i < rows.length; i += per) {
    const part = rows.slice(i, i + per);
    if (!stmt.has(part.length)) stmt.set(part.length, db.prepare(head + Array(part.length).fill(row).join(', ')));
    await stmt.get(part.length).run(...part.flat());
  }
}
async function writeChunkFiles(afs, dir, files) {
  if (!files.length) return;
  const db = afs.getDatabase(), now = Math.floor(Date.now() / 1000);
  const size = +((await db.prepare("SELECT value FROM fs_config WHERE key = 'chunk_size'").get())?.value || 4096);
  let ino = +((await db.prepare('SELECT coalesce(max(ino), 0) AS n FROM fs_inode').get())?.n || 0);
  try { ino = Math.max(ino, +((await db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'fs_inode'").get())?.seq || 0)); } catch {}
  const inodes = [], dentries = [], data = [];
  for (const [name, bytes] of files) {
    ino++; inodes.push([ino, FILE_MODE, bytes.length, now, now, now]); dentries.push([name, dir, ino]);
    for (let k = 0, at = 0; at < bytes.length; k++, at += size) data.push([ino, k, toBuffer(bytes.subarray(at, Math.min(at + size, bytes.length)))]);
  }
  await insertRows(db, 'INSERT INTO fs_inode (ino, mode, nlink, uid, gid, size, atime, mtime, ctime) VALUES ', '(?, ?, 1, 0, 0, ?, ?, ?, ?)', inodes);
  await insertRows(db, 'INSERT INTO fs_dentry (name, parent_ino, ino) VALUES ', '(?, ?, ?)', dentries);
  await insertRows(db, 'INSERT INTO fs_data (ino, chunk_index, data) VALUES ', '(?, ?, ?)', data, 32);
}
async function readChunkFiles(afs, dir) {
  const rows = await afs.getDatabase().prepare('SELECT d.name AS name, f.data AS data FROM fs_dentry d JOIN fs_data f ON f.ino = d.ino WHERE d.parent_ino = ? ORDER BY d.name, f.chunk_index').all(dir);
  const parts = new Map(); for (const r of rows) { if (!parts.has(r.name)) parts.set(r.name, []); parts.get(r.name).push(new Uint8Array(r.data)); }
  return parts;
}
const join = (list) => { const n = list.reduce((a, b) => a + b.length, 0), out = new Uint8Array(n); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; };

// some chunks' files, by name (a few: one statement each)
async function readSomeChunkFiles(afs, dir, names) {
  const q = afs.getDatabase().prepare('SELECT f.data AS data FROM fs_dentry d JOIN fs_data f ON f.ino = d.ino WHERE d.parent_ino = ? AND d.name = ? ORDER BY f.chunk_index');
  const parts = new Map(); for (const h of names) { const rows = await q.all(dir, h); if (rows.length) parts.set(h, rows.map((r) => new Uint8Array(r.data))); }
  return parts;
}
// chunks as they are in memory, by hash, the most recently used kept up to a budget of bytes: what a host that goes
// back to a recent snapshot already has (the page: a timeline scrubbed reads nothing from the file)
export class ChunkCache {
  constructor(bytes = 512 << 20) { this.max = bytes; this.bytes = 0; this.map = new Map(); }
  has(h) { return this.map.has(h); }
  get(h) { const d = this.map.get(h); if (d) { this.map.delete(h); this.map.set(h, d); } return d; }
  set(h, d) {
    if (this.map.has(h)) return this.get(h);
    this.map.set(h, d); this.bytes += d.length;
    for (const [k, v] of this.map) { if (this.bytes <= this.max) break; this.map.delete(k); this.bytes -= v.length; }
  }
}
const chunkNames = async (afs, dir) => new Set((await afs.getDatabase().prepare('SELECT name FROM fs_dentry WHERE parent_ino = ?').all(dir)).map((r) => r.name));

// a snapshot kept: { pc, pages, chunk, chunks, scanned, seq, base, screen, host, image, side, note, auto } -> its id.
// A snapshot after the first (base >= 0) holds the chunks it was given and, of the others, its base's (bases: each seq
// kept by this run -> its id, 0 the snapshot it went on from). Only the chunks given are hashed, only those no snapshot
// holds yet are written; the rest is the manifest. One transaction, so that a snapshot is there whole or not at all
export async function saveSnapshot(afs, s, { log = () => {}, bases = new Map(), cache = null } = {}) {
  const t0 = Date.now(), db = afs.getDatabase(), chunk = s.chunk || CHUNK_S0;
  const image = await readJSON(afs, '/machine/image.json');
  if (image && s.image && image.digest !== s.image.digest) throw new Error(`this state is of image ${image.digest}, not ${s.image.digest}`);
  const parent = (await afs.kv.get('machine:head')) || null;
  const dir = await chunkDir(afs);
  let list = [];
  if (s.base >= 0) {
    const id = bases.get(s.base), b = id && await readManifest(afs, id);
    if (!b || (b.chunk || CHUNK_S0) !== chunk) throw Object.assign(new Error(`the snapshot this one adds to (${id || `#${s.base}`}) is not in this state`), { base: true });
    list = b.chunks.filter(([i]) => !s.scanned[i]);
  }
  const known = await chunkNames(afs, dir), files = new Map(), tk = Date.now();
  const hashed = await eachOf(s.chunks, async (c) => [c.index, await sha256(c.data), c.data], 32);
  const th = Date.now();
  for (const [index, h, data] of hashed) { list.push([index, h]); if (!known.has(h) && !files.has(h)) files.set(h, data); cache?.set(h, data); }
  list.sort((x, y) => x[0] - y[0]);
  const zipped = await eachOf([...files], async ([h, data]) => [h, await codec.gzip(data)]);
  const fresh = zipped.length, freshBytes = zipped.reduce((n, [, z]) => n + z.length, 0), t1 = Date.now();
  await db.exec('BEGIN');
  try {
    if (!image && s.image) await writeJSON(afs, '/machine/image.json', s.image);
    await writeChunkFiles(afs, dir, zipped);
    const id = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '')}-${hex(crypto.getRandomValues(new Uint8Array(3)))}`;
    try { await afs.fs.mkdir('/machine/snapshots'); } catch {}
    await writeManifest(afs, { id, parent, created: new Date().toISOString(), host: s.host, note: s.note || '', auto: !!s.auto,
      pc: '0x' + BigInt.asUintN(64, BigInt(s.pc)).toString(16), pages: s.pages, chunk, side: s.side || [], screen: s.screen || '', chunks: list });
    await afs.kv.set('machine:head', id);
    await db.exec('COMMIT');
    if (s.seq !== undefined) bases.set(s.seq, id);
    const kib = chunk >> 10;
    await afs.tools.record('snapshot', Math.floor(t0 / 1000), Math.floor(Date.now() / 1000), { host: s.host, parent, auto: !!s.auto }, { id, chunks: list.length, looked: s.chunks.length, new: fresh, bytes: freshBytes });
    log(`snapshot ${id}${s.auto ? ' (autosave)' : ''}: ${list.length} chunks of ${kib} KiB, ${s.chunks.length} copied (${fresh} new, ${(freshBytes / 1024).toFixed(0)} KiB gzipped); read ${tk - t0} ms, hashed ${th - tk} ms, zipped ${t1 - th} ms, written ${Date.now() - t1} ms`);
    return id;
  } catch (e) { await db.exec('ROLLBACK').catch(() => {}); throw e; }
}

// Autosaves do not pile up: all but the newest `keep` of them go (never the head, never a snapshot someone took), a
// child of one that goes getting its parent, so that the tree stays a tree; then every chunk no snapshot holds
export async function pruneSnapshots(afs, { keep = 3, log = () => {} } = {}) {
  const db = afs.getDatabase(), head = await afs.kv.get('machine:head');
  let names = []; try { names = (await afs.fs.readdir('/machine/snapshots')).filter((n) => n.endsWith('.json')); } catch { return 0; }
  const all = (await Promise.all(names.map((n) => readManifest(afs, n.slice(0, -5))))).filter(Boolean).sort((a, b) => a.created.localeCompare(b.created));
  const autos = all.filter((m) => m.auto), drop = new Set(autos.slice(0, Math.max(0, autos.length - keep)).map((m) => m.id).filter((id) => id !== head));
  if (!drop.size) return 0;
  const byId = new Map(all.map((m) => [m.id, m])), up = (id) => { while (id && drop.has(id)) id = byId.get(id)?.parent || null; return id; };
  const held = new Set(); for (const m of all) if (!drop.has(m.id)) for (const [, h] of m.chunks) held.add(h);
  const dir = (await afs.fs.stat('/machine/chunks')).ino, gone = [...await chunkNames(afs, dir)].filter((h) => !held.has(h));
  const ino = db.prepare('SELECT ino FROM fs_dentry WHERE parent_ino = ? AND name = ?');
  const del = ['DELETE FROM fs_dentry WHERE ino = ?', 'DELETE FROM fs_data WHERE ino = ?', 'DELETE FROM fs_inode WHERE ino = ?'].map((q) => db.prepare(q));
  await db.exec('BEGIN');
  try {
    for (const m of all) if (!drop.has(m.id) && drop.has(m.parent)) await writeManifest(afs, { ...m, parent: up(m.parent) }, { fresh: false });
    for (const id of drop) { await afs.fs.unlink(`/machine/snapshots/${id}.json`); known(afs).delete(id); }
    for (const h of gone) { const r = await ino.get(dir, h); if (r) for (const d of del) await d.run(r.ino); }
    await db.exec('COMMIT');
  } catch (e) { await db.exec('ROLLBACK').catch(() => {}); throw e; }
  log(`pruned ${drop.size} autosave${drop.size === 1 ? '' : 's'} and ${gone.length} chunks no snapshot holds`);
  return drop.size;
}

// the snapshot to go on from (the head, or one by id): its manifest and its chunks
export async function loadSnapshot(afs, id = null, { log = () => {}, cache = null } = {}) {
  const t0 = Date.now();
  id = id || await afs.kv.get('machine:head'); if (!id) return null;
  const m = { ...await readManifest(afs, id) }; if (!m.id) throw new Error(`no snapshot ${id} in this state`);
  m.chunk = m.chunk || CHUNK_S0;
  // (only the chunks not in the cache: all the chunks' files in one statement when they are many, else one by one)
  const need = [...new Set(m.chunks.map(([, h]) => h))].filter((h) => !cache?.has(h)), dir = need.length ? (await afs.fs.stat('/machine/chunks')).ino : 0;
  const stored = need.length > 64 ? await readChunkFiles(afs, dir) : await readSomeChunkFiles(afs, dir, need), unzipped = new Map();
  const chunks = await Promise.all(m.chunks.map(async ([index, h]) => {
    const have = cache?.get(h); if (have) return [index, have];
    if (!stored.has(h)) throw new Error(`snapshot ${id}: its chunk ${h} is not in this state`);
    if (!unzipped.has(h)) unzipped.set(h, codec.gunzip(join(stored.get(h))));
    const data = await unzipped.get(h); cache?.set(h, data); return [index, data];
  }));
  log(`snapshot ${id} (from ${m.host}, ${m.created}): ${chunks.length} chunks of ${m.chunk >> 10} KiB read in ${Date.now() - t0} ms (${need.length} from the file)`);
  return { manifest: m, chunks };
}
export async function noteRestore(afs, id, host) { const t = Math.floor(Date.now() / 1000); await afs.tools.record('restore', t, t, { host }, { id }); }

export async function listSnapshots(afs) {
  let names = []; try { names = await afs.fs.readdir('/machine/snapshots'); } catch { return []; }
  const all = await Promise.all(names.filter((n) => n.endsWith('.json')).map((n) => readManifest(afs, n.slice(0, -5))));
  return all.filter(Boolean).map(({ chunks, screen, ...m }) => ({ ...m, chunks: chunks.length })).sort((a, b) => a.created.localeCompare(b.created));
}
export { exists };
