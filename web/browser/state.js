// SPDX-License-Identifier: GPL-2.0-or-later
// A machine's state in the page (web/state.mjs): an AgentFS database in OPFS, through agentfs-sdk on Turso's wasm build
// (bundled into /npm/agentfs-browser.js by tools/setup-agentfs.sh). The panel it adds says which file it is, how big,
// what it holds (its snapshots as a tree, by their parents) and what this run did (went on from one, or started over);
// it takes a snapshot, goes on from any snapshot or starts over, pushes the file to the server or pulls one from it
// (tools/serve.mjs --states: Node's runs read and write the same files), downloads it, opens one (or one dropped on the
// page: what it is is shown first, and a file of another image is refused), and makes a link (and its QR code) that
// opened anywhere fetches the file and goes on from it.
// Options: &state=<name> (the file: pisco-<name>.db; default the image's name; &state=0: none), &fresh=1, &at=<snapshot id>,
//          &pull=1 (the server's file first), &state_url=<a state file's URL> (that file first, in place of this
//          browser's, which is kept as <file>.previous; a share link), &snapshot_on=<text> (a snapshot when the
//          console prints it, then &push=1 pushes it), &turso=<a database's URL in Turso's cloud> (the file is its
//          replica, on Turso's sync build: its pull and push; its token is asked once and kept in localStorage).
//          &pull, &state_url, &fresh and &at are taken once: the address bar drops them, so that a reload goes on from
//          the last snapshot in OPFS
import { saveSnapshot, loadSnapshot, listSnapshots, noteRestore, readJSON, snapshotTree } from '../state.mjs';

const css = `#state{position:fixed;top:.5em;right:.5em;width:31em;max-height:calc(100vh - 1em);overflow:auto;background:#1c1c24f2;border:1px solid #445;border-radius:6px;padding:.6em .8em;font:12px/1.45 system-ui,sans-serif;color:#ccd;z-index:9}
#state b{color:#fff}#state .dim{color:#889}#state .now{margin:.3em 0;color:#9e9}#state .warn{color:#fc6}#state .bad{color:#f88}
#state button{font:12px system-ui;margin:.2em .2em 0 0;padding:.25em .6em;background:#2d2d3a;color:#eef;border:1px solid #556;border-radius:4px;cursor:pointer}
#state button:hover{background:#3d3d55}#state button.main{background:#2a4a35;border-color:#4a7}#state button.main:hover{background:#356045}
#state h4{margin:.7em 0 .2em;font-size:11px;font-weight:600;color:#99a;text-transform:uppercase;letter-spacing:.04em}
#state ul{list-style:none;margin:0;padding:0;max-height:13em;overflow:auto}#state li{cursor:pointer;padding:.05em .3em;border-radius:3px;white-space:nowrap}
#state li:hover{background:#2d2d3a;color:#fff}#state li.head .t{color:#8f8}#state li .tag{font-size:10px;padding:0 .35em;margin-left:.3em;border-radius:3px;background:#334}
#state .card{margin-top:.4em;padding:.4em .5em;border:1px solid #556;border-radius:4px;background:#24242e}
#state .share input{width:100%;box-sizing:border-box;font:11px monospace;background:#111;color:#ddd;border:1px solid #445;padding:.2em}
#state .share svg{display:block;margin:.4em auto 0;width:13em;height:13em;background:#fff}#state .msg{color:#9ab;margin-top:.4em;white-space:pre-wrap}
body.dropping::after{content:'drop a .db file to continue from it';position:fixed;inset:0;display:flex;align-items:center;justify-content:center;font:20px system-ui;color:#fff;background:#203a2acc;border:3px dashed #6c8;z-index:10}`;
const MiB = (n) => `${(n / 1048576).toFixed(1)} MiB`;
const when = (iso) => { const d = new Date(iso); if (isNaN(d)) return iso || '?'; const today = d.toDateString() === new Date().toDateString();
  return today ? d.toLocaleTimeString([], { hour12: false }) : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium', hour12: false }); };
const short = (digest) => (digest || '?').replace(/^sha256:/, '').slice(0, 12);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined)); return e; };
// what a state file is: its image, its snapshots, which one is its head (the one to go on from)
async function describe(afs) {
  const image = await readJSON(afs, '/machine/image.json'), list = await listSnapshots(afs), head = await afs.kv.get('machine:head');
  return { image, list, head, last: list.find((s) => s.id === head) || list.at(-1) || null };
}
export async function openPageState({ q, image, log, request }) {
  const name = q.get('state') || image.settings.name || 'machine', file = `pisco-${name}.db`;
  const opfs = await navigator.storage.getDirectory();
  let msg = null, lastMsg = '';
  const say = (s, cls = '') => { log(`state: ${s}`); lastMsg = s; if (msg) { msg.textContent = s; msg.className = `msg ${cls}`; } };
  const turso = q.get('turso');
  const lib = await import(q.get('agentfs') || (turso ? '/npm/agentfs-sync-browser.js' : '/npm/agentfs-browser.js'));
  const tokenKey = `pisco-turso-token:${turso}`, token = turso ? localStorage.getItem(tokenKey) || prompt(`Turso auth token for ${turso}`) || '' : '';
  if (turso && token) localStorage.setItem(tokenKey, token);
  const connect = (path = file) => (turso && path === file ? lib.connect({ path, url: turso, authToken: token, clientName: 'pisco-page' }) : lib.connect(path));
  const fileOf = async (f) => { try { return await (await opfs.getFileHandle(f)).getFile(); } catch { return null; } };
  const bytesOf = async (f = file) => new Uint8Array(await (await fileOf(f)).arrayBuffer());
  const sizeOf = async () => { let n = 0; for (const f of [file, `${file}-wal`]) n += (await fileOf(f))?.size || 0; return n; };
  const write = async (f, bytes) => {
    for (const x of [f, `${f}-wal`]) await opfs.removeEntry(x).catch(() => {});
    const w = await (await opfs.getFileHandle(f, { create: true })).createWritable(); await w.write(bytes); await w.close();
  };
  // a file from elsewhere in place of this browser's: this browser's kept as <file>.previous (one, the last)
  const replace = async (bytes) => { if (await fileOf(file)) await write(`${file}.previous`, await bytesOf()).catch(() => {}); await write(file, bytes); };
  const once = (keys) => { const u = new URL(location.href); for (const k of keys) u.searchParams.delete(k); history.replaceState(null, '', u.href); };
  const fetched = async (url, what) => {
    const r = await fetch(url); if (!r.ok) { say(`${what} has no state file (${r.status})`, 'warn'); return false; }
    const b = new Uint8Array(await r.arrayBuffer()); await replace(b); say(`${what}: ${MiB(b.length)} in place of this browser's ${file}`); return true;
  };
  if (q.get('state_url')) await fetched(new URL(q.get('state_url'), location.href).href, q.get('state_url')).catch((e) => say(`${q.get('state_url')}: ${e.message}`, 'bad'));
  else if (q.get('pull') === '1') await fetched(`/state/${file}`, `the server's ${file}`).catch((e) => say(`pull: ${e.message}`, 'bad'));
  once(['state_url', 'pull', 'fresh', 'at']);   // (a reload goes on from the file's last snapshot)
  let db = await connect(), afs = await lib.AgentFS.openWith(db);
  if (turso) { await db.pull(); say(`pulled from ${turso}`); }
  // the file whole, as one SQLite file: its log written into it, then read while the database is closed
  const whole = async () => { await db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); await db.close(); try { return await bytesOf(); } finally { db = await connect(); afs = await lib.AgentFS.openWith(db); } };
  const host = `${navigator.userAgentData?.brands?.find((b) => /Chrom/.test(b.brand))?.brand || 'a browser'} on ${navigator.platform || 'a page'}`;
  const reload = (params) => { const u = new URL(location.href); for (const k of ['fresh', 'at', 'pull', 'push', 'snapshot_on', 'state_url']) u.searchParams.delete(k); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v); location.href = u.href; };

  // ---- moving the file: the server (a stand-in for a store of state files), a download, a file opened or dropped ----
  const push = async (to = file) => { const b = await whole(); const r = await fetch(`/state/${to}`, { method: 'PUT', body: b });
    if (!r.ok) throw new Error(`push: ${r.status} ${await r.text()}`);
    say(`pushed ${file} (${MiB(b.length)}) to the server as ${to}${to === file ? `: SW_STATE=<states>/${file} goes on from it in Node` : ''}`); return to; };
  const download = async () => { const b = await whole(); el('a', { href: URL.createObjectURL(new Blob([b])), download: file }).click(); say(`${file}: ${MiB(b.length)}`); };
  // a file from this computer: what it is first (read from a copy in OPFS), then "continue from it" replaces this browser's
  let incoming = null;
  const consider = async (f) => {
    const bytes = new Uint8Array(await f.arrayBuffer()), tmp = 'pisco-incoming.db';
    let info = null;
    if (new TextDecoder().decode(bytes.subarray(0, 15)) !== 'SQLite format 3') info = { error: 'not a SQLite database' };
    else {
      await write(tmp, bytes);
      try { const d = await lib.connect(tmp); try { info = await describe(await lib.AgentFS.openWith(d)); } finally { await d.close(); } }
      catch (e) { info = { error: e.message }; }
      for (const x of [tmp, `${tmp}-wal`]) await opfs.removeEntry(x).catch(() => {});
    }
    incoming = { name: f.name, size: bytes.length, bytes, info }; await draw();
  };
  const accept = async () => { const b = incoming.bytes; incoming = null; await db.close(); await replace(b); reload({}); };
  const open = () => { const i = el('input', { type: 'file', accept: '.db,application/vnd.sqlite3,application/x-sqlite3' }); i.onchange = () => i.files[0] && consider(i.files[0]).catch((e) => say(e.message, 'bad')); i.click(); };
  addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
  addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dropping'); const f = e.dataTransfer.files[0]; if (f) consider(f).catch((err) => say(err.message, 'bad')); });
  // a link that, opened anywhere, fetches this state and goes on from it: the file is pushed under a name of its own
  // (its head snapshot's), so that the link keeps meaning that snapshot whatever this browser does next
  let shared = null;
  const share = async () => {
    const { head } = await describe(afs); if (!head) { say('take a snapshot first: a link gives the file whole, and it has none yet', 'warn'); return; }
    const to = await push(`${file.replace(/\.db$/, '').slice(0, 24)}-${head}.db`);
    const u = new URL(location.href);
    for (const k of ['fresh', 'at', 'pull', 'push', 'snapshot_on', 'state_url', 'turso']) u.searchParams.delete(k);
    if (q.get('image')) u.searchParams.set('image', new URL(q.get('image'), location.href).href);
    u.searchParams.set('state', name); u.searchParams.set('state_url', new URL(`/state/${to}`, location.href).href);
    shared = { url: u.href, svg: null };
    try { const { qrcode } = await import('/npm/qrcode-browser.js'); const qr = qrcode(0, 'L'); qr.addData(u.href); qr.make(); shared.svg = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true }); }
    catch (e) { shared.svg = null; shared.why = `no QR code (${e.message}: tools/setup-agentfs.sh installs its encoder)`; }
    await draw(); say(`a link to ${to}: opened in any browser that reaches this server, it fetches the file and goes on from snapshot ${head}`);
  };

  // ---- the panel ----
  document.head.append(el('style', { textContent: css }));
  const panel = el('div', { id: 'state' }); document.body.append(panel);
  let current = null, started = null;   // the snapshot this run went on from (then its own last), and how it began
  async function draw() {
    const { image: of, list, head, last } = await describe(afs), size = await sizeOf();
    const button = (label, fn, cls = '', title = '') => el('button', { textContent: label, className: cls, title, onclick: () => fn().catch((e) => say(e.message, 'bad')) });
    panel.replaceChildren(
      el('div', {}, el('b', { textContent: file }), el('span', { className: 'dim', textContent: ` · in this browser (OPFS) · ${MiB(size)}` })),
      el('div', { className: 'dim', textContent: `${of?.name || image.settings.name || 'machine'} · image ${short(of?.digest || image.digest)} · ${list.length} snapshot${list.length === 1 ? '' : 's'}${last ? `, the last ${when(last.created)} by ${last.host}` : ''}` }),
      el('div', { className: 'now', textContent: started ? `▶ this run ${started}` : '▶ starting…' }),
      el('div', {}, button('Take a snapshot', async () => { if (!request()) say('the machine is not running yet', 'warn'); else say('a snapshot…'); }, 'main', 'the machine as it is now, kept in the file'),
        list.length ? button('Continue from the last', async () => reload({}), '', 'reload the page and go on from the last snapshot') : null,
        button('Start over', async () => reload({ fresh: '1' }), '', 'boot the machine afresh: the file and its snapshots are kept')));
    if (incoming) {
      const i = incoming.info, ok = i && !i.error && i.last && (!i.image || i.image.digest === image.digest);
      const why = !i || i.error ? `not a state file: ${i?.error}` : !i.last ? 'no snapshot in it' : !ok ? `the state of another image (${i.image?.name || '?'} ${short(i.image?.digest)}): open it with that image` : '';
      panel.append(el('div', { className: 'card' }, el('b', { textContent: incoming.name }), ` · ${MiB(incoming.size)}`, el('br'),
        i && !i.error ? `${i.image?.name || '?'} · image ${short(i.image?.digest)} · ${i.list.length} snapshot${i.list.length === 1 ? '' : 's'}${i.last ? `, the last ${when(i.last.created)} by ${i.last.host}` : ''}` : '',
        why ? el('div', { className: 'bad', textContent: why }) : el('div', { className: 'warn', textContent: `continuing replaces this browser's ${file} (kept as ${file}.previous)` }),
        ok ? button('Continue from it', accept, 'main') : null, button('Cancel', async () => { incoming = null; await draw(); })));
    }
    panel.append(el('h4', { textContent: 'Snapshots' }));
    if (!list.length) panel.append(el('div', { className: 'dim', textContent: 'none yet: take one, or open or drop a .db file' }));
    else {
      const ul = el('ul');
      for (const [s, depth] of snapshotTree(list)) {
        const tags = [s.id === head && 'last', s.id === current && 'this run', !s.parent && 'booted'].filter(Boolean);
        ul.append(el('li', { className: s.id === head ? 'head' : '', title: `${s.id}, pc ${s.pc}: click to go on from it`, onclick: () => reload({ at: s.id }) },
          el('span', { textContent: `${' '.repeat(depth)}${s.parent ? '└ ' : '● '}` }), el('span', { className: 't', textContent: when(s.created) }),
          el('span', { className: 'dim', textContent: ` ${s.host} · ${MiB(s.chunks * 65536)}` }), ...tags.map((t) => el('span', { className: 'tag', textContent: t }))));
      }
      panel.append(ul); requestAnimationFrame(() => { ul.scrollTop = ul.scrollHeight; });
    }
    panel.append(el('h4', { textContent: 'Move it' }), el('div', {},
      button('Push', () => push(), '', 'to the server (tools/serve.mjs --states): Node goes on from it there'), button('Pull', async () => reload({ pull: '1' }), '', "the server's file in place of this one"),
      button('Download', download), button('Open…', async () => open(), '', 'or drop a .db file on the page'), button('Share link', share, '', 'a link (and a QR code) that goes on from the last snapshot anywhere'),
      ...(turso ? [button('Push to Turso', async () => { await db.push(); say(`pushed to ${turso}`); }), button('Pull from Turso', async () => { await db.pull(); await draw(); say(`pulled from ${turso}`); })] : [])));
    if (shared) {
      const box = el('div', { className: 'card share' }, el('input', { value: shared.url, readOnly: true, onclick: (e) => e.target.select() }),
        button('Copy', async () => { await navigator.clipboard.writeText(shared.url); say('the link is copied'); }), button('Close', async () => { shared = null; await draw(); }));
      if (shared.svg) { const d = el('div'); d.innerHTML = shared.svg; box.append(d); } else box.append(el('div', { className: 'dim', textContent: shared.why }));
      panel.append(box);
    }
    msg = el('div', { className: 'msg', textContent: lastMsg }); panel.append(msg);
  }
  await draw();

  return {
    // the snapshot to go on from, or null: boot
    async restore() {
      const fresh = async (why) => { started = why; await draw(); return null; };
      if (q.get('fresh') === '1') return fresh('started over (the file keeps its snapshots)');
      const got = await loadSnapshot(afs, q.get('at') || null, { log: (s) => say(s) }); if (!got) return fresh('booted (the file had no snapshot)');
      const want = await readJSON(afs, '/machine/image.json');
      if (want && want.digest !== image.digest) { say(`${file} is the state of image ${want.digest}, not this one`, 'bad'); return fresh('booted: the file is of another image'); }
      await noteRestore(afs, got.manifest.id, host); current = got.manifest.id;
      started = `went on from the snapshot of ${when(got.manifest.created)} by ${got.manifest.host}`; await draw();
      return { pc: got.manifest.pc, pages: got.manifest.pages, chunks: got.chunks, screen: got.manifest.screen, side: got.manifest.side, id: got.manifest.id, from: got.manifest.host };
    },
    // the worker's snapshot (host_snapshot): kept in the file, its parent the snapshot this run went on from (or its last)
    async save(s) {
      const id = await saveSnapshot(afs, { ...s, parent: current, host, image: { digest: image.digest, name: image.settings.name } }, { log: say });
      current = id; await draw(); say(`snapshot ${id} kept in ${file}`);
      if (q.get('push') === '1') await push();
      if (turso) { await db.push(); say(`snapshot ${id} pushed to ${turso}`); }
      return id;
    },
  };
}
