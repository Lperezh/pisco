#!/bin/bash
# SPDX-License-Identifier: GPL-2.0-or-later
# build-linux-demo.sh [out dir, default out/linux-demo]: the demo image's files (recipes/linux-demo, docs/linux.md):
# the kernel and busybox tools/build-linux.sh built (out/linux: run it first), and sprout (fixtures/linux-sprout).
#   initramfs.cpio  /init (recipes/linux-demo/init), busybox and a link to it for each applet, /bin/sprout;
#                   uncompressed, written by the kernel's own gen_init_cpio
#   root/           the app's folder: vmlinux, initramfs.cpio, and the programs lifted with the kernel
# Environment: LINUX (tools/build-linux.sh's out dir, default out/linux), MUSL (musl's folder).
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd); out=$(mkdir -p "${1:-$root/out/linux-demo}" && cd "${1:-$root/out/linux-demo}" && pwd)
lx=${LINUX:-$root/out/linux}; V=6.18.65
bb=$lx/build/busybox-1.36.1/busybox_unstripped; cpio=$lx/build/obj-$V/usr/gen_init_cpio
for f in "$lx/vmlinux" "$bb" "$cpio"; do [ -x "$f" ] || [ -f "$f" ] || { echo "build-linux-demo.sh: no $f (tools/build-linux.sh first)" >&2; exit 2; }; done
sp=$(MUSL=${MUSL:-$HOME/tools/musl-1.2.5} "$root/fixtures/linux-sprout/build.sh" "$out/build/sprout")
{ echo "dir /bin 755 0 0"; for d in dev proc sys tmp etc root; do echo "dir /$d 755 0 0"; done
  echo "nod /dev/console 600 0 0 c 5 1"
  echo "file /bin/busybox $bb 755 0 0"
  echo "file /bin/sprout $sp 755 0 0"
  for a in $("$bb" --list); do echo "slink /bin/$a busybox 777 0 0"; done
  echo "file /init $root/recipes/linux-demo/init 755 0 0"; } > "$out/initramfs.list"
"$cpio" -t 0 "$out/initramfs.list" > "$out/initramfs.cpio"
rm -rf "$out/root"; mkdir -p "$out/root"; cp "$lx/vmlinux" "$out/initramfs.cpio" "$out/root/"; cp "$bb" "$out/root/busybox"; cp "$sp" "$out/root/sprout"
echo "$out: initramfs.cpio ($(stat -c %s "$out/initramfs.cpio") bytes), root/"
