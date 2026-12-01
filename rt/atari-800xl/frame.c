// SPDX-License-Identifier: GPL-2.0-or-later
// The PIA (the joysticks on port A: right, left, down, up in bits 3 to 0, 0 when pushed; port B, the XL's memory
// switches, read as all on), the frame to the page at each vertical blank (240 lines of 384 hi-res pixels, shown
// twice as large), the keys read then (the arrows and Space the joystick, F2 START, F3 SELECT, F4 OPTION), and the
// 800XL's colours: 16 hues of 8 luminances, worked out as NTSC makes them from GTIA's colour clock.
#include <math.h>
#include <time.h>
#include "rt.h"
#include "gpu_ring.h"
#include "input.h"
#include "atari-800xl/a8.h"
HOST("frame_dump") void host_frame_dump(u32 pixels, u32 width, u32 height, u32 frame);

extern u8 a8_frame_pixels[240][384];
static u8 porta = 0xFF, pactl, pbctl;
static u64 frames;
static u32 texture, palette[256];

u8 a8_pia_read(u16 a) {
  switch (a & 3) { case 0: return porta; case 1: return 0xFF; case 2: return pactl; default: return pbctl; }
}
void a8_pia_write(u16 a, u8 v) { if ((a & 3) == 2) pactl = v; else if ((a & 3) == 3) pbctl = v; }

static void colours(void) {
  for (int c = 0; c < 256; c++) {
    int hue = c >> 4, lum = (c >> 1) & 7;
    double y = 0.08 + lum / 7.0 * 0.86, s = hue ? 0.20 : 0, a = (hue - 1) * (2 * M_PI / 15) + 2.6;
    double i = s * cos(a), q = s * sin(a);
    double r = y + 0.956 * i + 0.621 * q, g = y - 0.272 * i - 0.647 * q, b = y - 1.106 * i + 1.703 * q;
    #define CL(v) (u32)((v) < 0 ? 0 : (v) > 1 ? 255 : (v) * 255)
    palette[c] = 0xFF000000u | CL(b) << 16 | CL(g) << 8 | CL(r);
  }
}

static void read_input(void) {
  input_poll();
  const u8 *k = input_keys();
  u8 stick = 0x0F;
  if (k[0xC8]) stick &= ~1; if (k[0xD0]) stick &= ~2; if (k[0xCB]) stick &= ~4; if (k[0xCD]) stick &= ~8;
  porta = (u8)(0xF0 | stick);
  u8 consol = 7; if (k[0x3C]) consol &= ~1; if (k[0x3D]) consol &= ~2; if (k[0x3E]) consol &= ~4;
  a8_input(stick, k[0x39] != 0, consol);
}

void a8_frame(void) {
  if (!palette[0]) colours();
  frames++;
  enum { W = 768, H = 480 };
  if (!texture) {
    texture = 0x7001;
    u32 w[14] = { texture, 2, 28, W, 0, H, 1, 1, 1, 0, 0, 0, 0, 0 };   // a 2D RGBA8 texture
    rt_gpu_rec_words(GPU_R_RESOURCE, w, 14);
  }
  u32 pitch = W * 4;
  u8 *p = rt_gpu_rec_begin(GPU_R_WRITE_TEXTURE, 36 + H * pitch); u32 *w = (u32 *)p;
  w[0] = texture; w[1] = 0; w[2] = 0; w[3] = 0; w[4] = 0; w[5] = W; w[6] = H; w[7] = 1; w[8] = pitch;
  u32 *dst = (u32 *)(p + 36);
  for (u32 y = 0; y < 240; y++) {
    u32 *row = dst + y * 2 * W;
    for (u32 x = 0; x < 384; x++) { u32 c = palette[a8_frame_pixels[y][x]]; row[2 * x] = row[2 * x + 1] = c; }
    memcpy(row + W, row, pitch);
  }
  rt_gpu_rec_end_quiet();
  rt_gpu_present(texture, frames, 1);
  rt_clock_advance_frame();
  static int dump = -1; static u32 max_frames;
  if (dump < 0) { const char *d = getenv("SW_DUMP_RAW"), *m = getenv("SW_MAX_FRAMES"); dump = d && *d; max_frames = m && *m ? (u32)atoi(m) : 0; }
  if (dump) {
    static u32 *rgba; if (!rgba) rgba = malloc(384 * 240 * 4);
    for (u32 i = 0; i < 384 * 240; i++) rgba[i] = palette[a8_frame_pixels[i / 384][i % 384]];
    host_frame_dump((u32)(uptr)rgba, 384, 240, (u32)frames);
  }
  session_frame((u32)frames);
  read_input();
  if (max_frames && frames >= max_frames) { rt_log("atari-800xl: %u frames presented (SW_MAX_FRAMES)", max_frames); rt_gpu_drain(); rt_exit_process(0); }
  if (!rt_clock_virtual()) {   // the page's 60 frames a second
    static u64 next_us; u64 now = rt_uptime_us();
    if (next_us < now || next_us - now > 100000) next_us = now;
    next_us += 16684;   // 262 lines of 114 cycles at 1.79 MHz
    if (next_us > now) { struct timespec t = {0, (long)(next_us - now) * 1000}; nanosleep(&t, 0); }
  }
}

void rt_session_shot(const char *name, u32 frame) {
  rt_log("checkpoint %s frame %u", name, frame);
  if (!rt_gpu_ring) return;
  char text[64]; int n = snprintf(text, sizeof text, "shot %s", name);
  u8 *p = rt_gpu_rec_begin(GPU_R_MARK, (u32)n); memcpy(p, text, (size_t)n); rt_gpu_rec_end();
}
