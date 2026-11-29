# Draft: a report to the x86-64 fork of unkernel (not posted)

A draft for the fork's author (`JeremySu0818/unkernel`, branch `x64-main`, issue 92 upstream); posting it is the
owner's decision. Measured on the release `v0.2.0-261127-3b71fa5-x64.2` (`unkernel.wasm`, sha256
`3ae536ee…51be`), on unkernel's SDK `0.2.0-261127-3b71fa5` under Node 24, one CPU.

---

Thanks for the x86-64 front end: it booted on the upstream SDK unchanged and ran our process and libc tests as
natively. Running our instruction tests found two bugs and some slow paths. Each comes with a small static program
(musl, `-O1`/`-O2`); the sources are below.

**1. Scalar SSE and AVX arithmetic with a memory operand reads 16 bytes.** With the operand in the last bytes of
a mapping (the next page unmapped), these fault with SIGSEGV at the next page, with the JIT on and off: `addss`,
`subss`, `mulss`, `divss`, `minss`, `maxss`, `sqrtss`, `addsd`, `mulsd`, `divsd`, `sqrtsd`, `cvtss2sd`,
`cvtsd2ss`, `vaddss`, `vfmadd231ss`. `movss`, `movsd`, `movd`, `movq`, `comiss`, `ucomisd`, `cvttss2si`,
`pinsrd` and `vbroadcastss` are right. A buffer from `malloc` that ends on a page boundary is enough: a loop that
sums floats faults at its last element. (`ssemem.c`, `float.c`)

**2. `vdpps` and `vtestps` raise SIGILL**, while `/proc/cpuinfo` lists AVX2, so programs built for it use them.
(`_mm_dp_ps`, `_mm256_testc_ps`)

**3. Slow paths** (4 MiB, against the aarch64 kernel from the same SDK): `sha256sum` 4.1 s against 0.2 s and
`sha1sum` 2.1 s against 0.23 s (busybox takes the SHA-NI path, since `sha_ni` is advertised); `head -c 4M
/dev/zero > file` about 2.2 s against under 0.1 s; integer code otherwise 1.4 to 2.8 times aarch64's time.

The programs: `tools/x64/repro/ssemem.c`, `float.c` and `tools/x64/avx-each.sh` (a fixture of 120 AVX checks
run one at a time) in our repository; the expected outputs are what they print on an x86-64 CPU.
