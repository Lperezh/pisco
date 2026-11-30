# The DOS platform (`dos`)

**Experimental. This page may change without a new schema.**

`base/dos:1` runs a 32-bit protected-mode program in the Linear Executable (LE) format behind an MZ extender stub.
The runtime starts the LE entry point with the program's stack and DOS program segment prefix. It supplies DPMI,
DOS and BIOS services, keyboard scan codes, the timer, an `int 33h` mouse, VGA mode 13h, a Sound Blaster and OPL3.

The runtime maps `C:\DAGGER` to the app's folder and resolves DOS paths case-insensitively. The standalone module
loads the executable and app files from that folder. [The Daggerfall guide](../../daggerfall.md) shows how to build
such a module with `tools/build-app.sh` and run it in Node or in the browser. DOS recipe and image support are pending.
