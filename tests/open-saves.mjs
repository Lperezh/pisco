// SPDX-License-Identifier: GPL-2.0-or-later
// tests/open-saves.mjs <page url> <chrome profile> <app> write|read: for tests/store.sh, the page that `pisco open`
// serves, in headless Chrome with a profile kept between runs. write: once the page has opened the app's storage
// (OPFS, web/browser/main.js openStore), a file is put there as the app would save it. read: the page must say it
// found that file ("storage: 1 file(s) from earlier sessions"). Two runs of `pisco open` find it only if the page is
// served from the same origin both times (OPFS is per origin, port included). Exit 0 when it holds.
// CHROME: Chrome's program (default google-chrome).
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const [url, profile, app, mode] = process.argv.slice(2);
const dbg = 30000 + Math.floor(Math.random() * 20000);
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-sandbox', 'about:blank'], { stdio: 'ignore' });
// Chrome is closed through its DevTools (Browser.close), so that what the page wrote to OPFS is on disk in the profile
// before the next run reads it (a kill may leave it unwritten on a slow machine)
let browserWs = null;
const end = (code, why) => {
  if (why) console.log(why);
  chrome.once('exit', () => process.exit(code));
  if (browserWs) browserWs.send(JSON.stringify({ id: 1, method: 'Browser.close' })); else chrome.kill();
  setTimeout(() => { chrome.kill(); process.exit(code); }, 10000);
};
setTimeout(() => end(1, `${mode}: no answer in 60 s`), 60000);
let page = null;
for (let i = 0; i < 100 && !page; i++) {
  try { page = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find((t) => t.type === 'page'); } catch { await new Promise((r) => setTimeout(r, 100)); }
}
if (!page) end(1, 'Chrome did not start');
try { browserWs = new WebSocket((await (await fetch(`http://127.0.0.1:${dbg}/json/version`)).json()).webSocketDebuggerUrl); } catch {}
const ws = new WebSocket(page.webSocketDebuggerUrl);
let n = 0, written = false; const send = (method, params = {}) => ws.send(JSON.stringify({ id: ++n, method, params }));
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  // the write's answer: the file read back, then Chrome closed
  if (written && m.id === n) { const v = m.result?.result?.value; end(v === 'kept' ? 0 : 1, v === 'kept' ? '' : `the file was not written: ${JSON.stringify(m)}`); return; }
  if (m.method !== 'Runtime.consoleAPICalled') return;
  const text = m.params.args.map((a) => a.value ?? '').join(' ');
  if (mode === 'read' && /^storage: 1 file\(s\) from earlier sessions/.test(text)) end(0);
  if (mode === 'read' && /^pisco exit/.test(text)) end(1, 'the page found no file from the earlier run');
  if (mode === 'write' && /^pisco exit/.test(text) && !written) {
    // as the page saves one of the app's files: pisco/<the app's key>/<name>, written and read back
    send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => { const r = await navigator.storage.getDirectory(); const d = await (await r.getDirectoryHandle('pisco', { create: true })).getDirectoryHandle(encodeURIComponent('image:${app}'), { create: true }); const w = await (await d.getFileHandle('kept.txt', { create: true })).createWritable(); await w.write('kept'); await w.close(); return await (await (await d.getFileHandle('kept.txt')).getFile()).text(); })()` });
    written = true;
  }
};
ws.onopen = () => { send('Runtime.enable'); send('Page.navigate', { url }); };
fs.mkdirSync(profile, { recursive: true });
