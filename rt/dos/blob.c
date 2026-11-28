// SPDX-License-Identifier: GPL-2.0-or-later
// Code a DOS program loads from a file and far-calls through a selector of its own (HMI's sound drivers): lifted
// with the program at a home address each (crates/lifter/src/dos.rs BLOBS). A far call to a selector whose base is
// not 0 finds which driver that memory holds by its first bytes and runs the lifted one; while it runs, a near
// call to one of its offsets (its table of functions) is to its home.
#include "dos.h"

extern const u32 rt_dos_blobs[]; extern const unsigned rt_dos_blob_count; extern const unsigned char rt_dos_blob_heads[][64];
u32 dos_blob_home, dos_blob_size;

static int blob_at(u32 base) {
  static u32 cache_base[8]; static int cache_k[8]; static unsigned next;
  for (int i = 0; i < 8; i++) if (cache_base[i] == base && base) {
    int k = cache_k[i]; u32 n = rt_dos_blobs[2 * k + 1] < 64 ? rt_dos_blobs[2 * k + 1] : 64;
    if (!memcmp((const void *)GP(base), rt_dos_blob_heads[k], n)) return k;
  }
  for (unsigned k = 0; k < rt_dos_blob_count; k++) {
    u32 n = rt_dos_blobs[2 * k + 1] < 64 ? rt_dos_blobs[2 * k + 1] : 64;
    if (!memcmp((const void *)GP(base), rt_dos_blob_heads[k], n)) {
      cache_base[next & 7] = base; cache_k[next & 7] = (int)k; next++;
      return (int)k;
    }
  }
  return -1;
}

void dos_call_far(Cpu *c, u16 sel, u32 off) {
  u32 base = (sel >> 3) < DESCS ? dos_desc[sel >> 3].base : 0;
  u16 cs = c->sel[1]; u32 home = dos_blob_home, size = dos_blob_size, delta = dos_code_delta;
  c->sel[1] = sel;
  if (!base) { dos_blob_home = dos_blob_size = 0; dos_code_delta = 0; rt_call(c, off); }
  else {
    int k = blob_at(base);
    if (k < 0) rt_fatal("dos: a far call to %x:%x (memory at 0x%x), which holds no code the lifter knows", sel, off, base);
    static int said; if (!said++) rt_log("dos: a far call into code the program loaded: %x:%x, base 0x%x, lifted at 0x%x", sel, off, base, rt_dos_blobs[2 * k]);
    dos_blob_home = rt_dos_blobs[2 * k]; dos_blob_size = rt_dos_blobs[2 * k + 1];
    // its patched fields (its own selector) read from where it was loaded: SW_DOS_DRIVER_FIELDS=1, for now (music
    // then plays in HMI's FM driver, but its note-on runs out of memory in the first dungeon: docs/daggerfall.md)
    static int fields = -1; if (fields < 0) fields = getenv("SW_DOS_DRIVER_FIELDS") != 0;
    if (fields) dos_code_delta = base - dos_blob_home;
    rt_dispatch(c, dos_blob_home + off);
  }
  dos_blob_home = home; dos_blob_size = size; dos_code_delta = delta; c->sel[1] = cs;
}
