# The Elder Scrolls II: Daggerfall (2026-11-28)

The first DOS game: Bethesda's Daggerfall (1996), the copy Steam gives away (app 1812390). It is a 32-bit
protected-mode program, Watcom C/C++ and TASM, under the CauseWay DOS extender. Pisco lifts `FALL.EXE` itself to
WebAssembly and runs it on the DOS runtime (`base/dos`, `rt/dos/`). No emulator runs the game: DOSBox is used only
as the oracle, to see what a screen should look like. The game's files stay outside the repository. This page holds
names, sizes and hashes only.

## The files

| | |
|---|---|
| Steam | app 1812390, free; `DF/DAGGER/` (the game, 1443 files in `ARENA2/`) and a DOSBox 0.74 to run it, about 1 GB |
| `FALL.EXE` | 1,864,183 bytes, sha256 `0c89487dc2e08f5a811c548d509d873fc7c868c6ab5b191cdca087ccff4c1bea`; an MZ stub and an LE program of 3 objects (code at 0x10000, data with TASM code at 0xc0000, data at 0x170000; loaded 1 MB higher) |
| `HMIDRV.386`, `HMIMDRV.386` | HMI's SOS sound drivers: native code the game loads at run time (sha256 of `HMIDRV.386`: `348ca810...5d65bcf`) |
| `HMISET.CFG` | the sound devices. Steam's says a Sound Blaster at 220h, IRQ 5, DMA 1 |

`tools/daggerfall-dir.sh <Steam's DAGGER folder> <folder>` makes the folder pisco runs the game from. It links the
game's files and writes an `HMISET.CFG` of its own, with no sound device by default (see "Sound" below).

## Running it

```
tools/daggerfall-dir.sh ".../steamapps/common/The Elder Scrolls II Daggerfall/DF/DAGGER" ~/daggerfall-run
BASE=dos tools/build-app.sh ~/daggerfall-run/FALL.EXE out/daggerfall
SW_CLOCK=16667 node web/run-node.mjs out/daggerfall/app.wasm ~/daggerfall-run/FALL.EXE z.cfg     # Node
CHROME_ARGS=--disable-extensions node tools/run-chrome.mjs out/daggerfall/app.wasm ~/daggerfall-run/FALL.EXE z.cfg
```

`z.cfg` is the game's own argument: `DAGGER.EXE`, the launcher Steam's DOSBox runs, starts `fall.exe z.cfg`. Its `path` line names `c:\dagger\arena2\`, which
the runtime finds in the program's folder. In the page, keys go to the game as scan codes and the mouse as int 33h.
`SW_SESSION` scripts drive it in Node. A new game from the main menu to the first dungeon is about 100 steps:
province, race, gender, class, name, face, stats, skills, reflexes, then the intro.

## What the lift needed

- **LE programs** (`crates/lifter/src/dos.rs`): objects, fixups, and code in the data object. Calls from code
  into a data object, and handlers a module installs, are found as code; the rest of that object is data.
- **Self-modifying code.** Daggerfall's TASM blitters and renderers write strides, offsets and texture
  addresses into their own instructions, over placeholders such as 100000.
  - A fixup that points inside an instruction is a field the program writes. The lifted code reads that field from
    memory where the instruction runs.
  - A `mov byte [routine], 0C3h` that cuts an unrolled routine short is checked at each instruction of the routine.
  - The lighting routines are patched, then copied to the heap, once for each light. A `rep movs` from a lifted
    function's first byte is noted. A call into the copy runs the original's lifted code, with its fields read from
    the copy.
- **Overlapping instructions.** Watcom's `test ax, imm` hides a `mov edi, ecx` that a jump reaches. Falling into an
  instruction that is already lifted goes to its label.
- **Calls that are jumps.** The span loop "calls" a sentinel whose code discards the call's return address and the
  loop's pushes, and then returns from the loop's function. When a callee returns somewhere else and this call's
  frame is gone from the stack, the lifted caller returns too.
- **The DOS runtime:**
  - **DPMI:** CauseWay's own functions 0xFF26 and 0xFF30 are not answered; the game goes on without them.
  - **Divide errors** go to the game's DPMI exception handler.
  - **Hardware:** the 8253 timer at the rate the game sets, a keyboard (scan codes, including E0-prefixed ones),
    an int 33h mouse (the motion counters the game reads), and VGA mode 13h, presented at 640x400.

## Status

| Milestone | |
|---|---|
| Downloaded | yes (Steam) |
| Loads and lifts | yes: 4246 functions, 1059 entries into code in the data object |
| Intro | the Bethesda logo, the Daggerfall logo, the main menu |
| Main menu, keyboard, in Chrome | yes (headless Chrome, WebGPU page): S starts a new game |
| Character creation | yes, all of it, in Node |
| The first dungeon | the HUD, the compass, turning and walking. The 3D view is still mostly black (see below) |
| Sound | not yet |

## Sound

Daggerfall plays sound through HMI's SOS. `HMIDRV.386` holds a driver for each card, and the game loads the one
`HMISET.CFG` names, then calls into it. That code is not in `FALL.EXE`, so a static lift does not have it. The way
forward is to lift the driver file too, as a second image at the address the game loads it, or to answer SOS's
calls in the runtime with the Sound Blaster `rt/dos/sb.c` already emulates. Until then the run folder says "no
digital device, no MIDI device", and the game runs silent.

## Licensing

Everything added for this is our own code, GPL-2.0-or-later. No code from DOSBox, CauseWay or HMI is used. DOSBox
(GPL-2.0) only ran the game to compare screens. The game's files are Bethesda's and are never committed: the run
folder links to the Steam copy.
