// SPDX-License-Identifier: GPL-2.0-or-later
// Sound: no card yet. The Sound Blaster's ports (220h-22Fh) read as nothing there, so a program's detection finds
// none, and the DMA controller's registers are kept and read back.
#include "dos.h"

static u8 dma[0x100];
void dos_sb_init(void) {}
u32 dos_sb_in(u16 port) { (void)port; return 0xFF; }
void dos_sb_out(u16 port, u8 v) { (void)port; (void)v; }
u32 dos_dma_in(u16 port) { return dma[port & 0xFF]; }
void dos_dma_out(u16 port, u8 v) { dma[port & 0xFF] = v; }
