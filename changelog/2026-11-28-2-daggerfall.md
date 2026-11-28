---
title: Daggerfall, a DOS game, into its first dungeon
---
The Elder Scrolls II: Daggerfall (1996, free on Steam) runs lifted: `FALL.EXE` is a 32-bit DOS program under the
CauseWay extender, and pisco lifts it to WebAssembly and runs it on a new DOS runtime, with no emulator. It reaches
the main menu in the page (headless Chrome, keyboard). In Node it goes through character creation into Privateer's
Hold, where the HUD and compass draw and the player turns and walks. The game's files stay outside the repository
(`tools/daggerfall-dir.sh`). [docs/daggerfall.md](docs/daggerfall.md) has the details.

- **LE programs and a DOS runtime** (`base/dos`): DPMI, the BIOS, int 21h, int 33h, the timer and keyboard
  interrupts, VGA mode 13h.
- **Self-modifying code lifted**:
  - fields a program writes into its own instructions are read where they run;
  - routines cut short by a written `ret` are checked;
  - code copied to the heap and run there uses the copy's fields.
- **Odd control flow**: overlapping instructions, and "calls" that discard their own return address.

Still missing: most of the 3D view (walls draw black), sound (HMI's drivers are code the game loads at run time),
and the dungeon in the page.
