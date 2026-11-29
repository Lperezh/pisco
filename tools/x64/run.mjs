// SPDX-License-Identifier: GPL-2.0-or-later
// run.mjs <sdk dir> <kernel.wasm> [--distro <image.erofs>] [--net] [--nojit] [--mem MiB] [--mount <host dir>:<guest path>]
//   -- <sh command>
// One shell command in a guest of unkernel's Node SDK, on a kernel given by its file (docs/research/x86-paths.md:
// the x86-64 kernel of the fork, or upstream's aarch64 one): prints its stdout, then "exit N, T ms" on stderr.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const a = process.argv.slice(2), at = a.indexOf("--");
const opt = (n) => { const i = a.indexOf(n); return i >= 0 && i < at ? a[i + 1] : undefined; };
const sdk = await import(pathToFileURL(resolve(a[0], "dist/node.mjs")).href);
const options = { kernel: resolve(a[1]), memoryMiB: Number(opt("--mem") ?? 2048) };
if (opt("--distro")) options.distro = resolve(opt("--distro"));
if (a.slice(0, at).includes("--net")) options.net = sdk.directBackend();
if (a.slice(0, at).includes("--nojit")) options.jit = false;   // (kwemu interprets everything)
if (opt("--mount")) { const [host, guest] = opt("--mount").split(":"); options.mounts = { [guest]: sdk.nodeFs(resolve(host)) }; }
const t0 = performance.now();
const vm = await sdk.createKernel(options);
const boot = performance.now() - t0;
const t1 = performance.now();
const r = await vm.exec("/bin/sh", ["-c", a.slice(at + 1).join(" ")], { user: "root" });
// (wait for the writes: process.exit drops what a pipe has not taken yet)
const put = (stream, text) => new Promise((done) => stream.write(text, done));
await put(process.stdout, r.stdout);
if (r.stderr) await put(process.stderr, r.stderr);
console.error(`exit ${r.exitCode}${r.signal ? " signal " + r.signal : ""}, boot ${boot.toFixed(0)} ms, command ${(performance.now() - t1).toFixed(0)} ms`);
await vm.stop?.();
process.exit(r.exitCode ?? 1);
