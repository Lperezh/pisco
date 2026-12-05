---
date: 2026-12-04
measured:
  pisco: b8692bf (main, 0.3.0); the lifter built from it, unchanged
  machine: a cloud VM, Intel Xeon @ 2.90 GHz, 4 logical CPUs, 8 GiB, Linux x86-64
  app: a third-party Android app, the owner's own APK (not named here); nothing of it is in the repository
  android: the Android 13 (SDK 33, LineageOS 20, arm64) boot classpath, read from a system image
  jvm: Temurin 27.0.1 (the oracle, and Robolectric's host)
  robolectric: 4.18.1 with android-all-instrumented 13-robolectric-9030017-i7; dex2jar 2.4.39
  d8: R8 9.5.34
  compiler: wasi-sdk 34 (clang 23.1.0), PISCO's target flags
  node: v24.22.2
status: research (AR0), done; no runtime is built. The harness is in android-runtime/; nothing of it is in crates/, rt/ or web/
---

# An Android runtime: a spike

Can PISCO run one Android app (a third-party app, the owner's; not named here) the way it runs a Windows game:
the app's own code recompiled to WebAssembly, and Android imitated where the app meets it, with no kernel and no
system image? The other route, a whole Android lifted on the Microvm runtime, was set aside before the spike: a
system for one app. This page measures the four things such a runtime would stand on, and says yes or no on the
numbers.

## Short answer

- **Yes, nothing found blocks it; and it would be the largest runtime here.** Each of the four parts below worked
  at the size of a spike. What the spike did not build is larger than what it did: the class library on our
  translator, a collector, threads, reflection, and the natives behind graphics, text and media.
- **The native libraries need no new front end.** The APK ships x86-64 builds of its libraries (all but ffmpeg),
  and the lifter from `main` reads them: 99.0 to 100 % of their instructions. It lacks a front door for ELF shared
  objects and about ten SSE4.1 instructions.
- **Dalvik bytecode goes to C and to wasm.** A 1,515-line translator's output prints, byte for byte, what the JVM
  prints for our fixture. Every one of the app's 78,113 methods translates. As wasm the app's code is about
  21 MB (an estimate), and tight loops run within 1.14 times HotSpot; object-heavy code is 7 times slower.
- **The app's own code starts on the real framework code with no Android under it.** Under Robolectric on a
  desktop JVM, with four workarounds, it reaches its login screen, drawn as the real app draws it. It loads 2,822
  of the framework's 39,356 classes on the way (7.2 %).
- **So the design is: AOSP's own framework and class library (Apache-2.0 and GPL-2.0 with the Classpath exception),
  translated like the app, with their native methods and the system services behind them written by the runtime.**
  It is what layoutlib and Robolectric do on a JVM. Writing the framework's classes again, as Wine does Win32, is
  not needed and would be far more work: the app references 1,283 framework classes and 7,746 methods.
- **Recommendation:** go on in rungs ([below](#rungs)), the cheapest first: the licence library lifted and called.
  Before any framework work, two more spikes decide the cost: the real class library booting on the translator,
  and AOSP's graphics natives compiled for wasm.

## 1. The native libraries

The APK holds four sets of libraries. The x86-64 set is the app's own library (its licence library), a GIF
decoder's, a networking library's (its cryptography included) and `libc++_shared.so`; only the ARM and 32-bit x86
sets have ffmpeg, which the code treats as optional.

The lifter's ELF front door takes a static, fixed program only. `android-runtime/native/prelink.py` does once what a
loader would (the image at a base, its relocations applied, the executable segment cut down to its code sections)
and lists the addresses code starts at; the lifter then reads the result:

| Library | Size | Functions | Instructions | Not lifted |
|---|---|---|---|---|
| the app's own (the licence library) | 48 KB | 68 | 7,608 | 78 (1.03 %): `blendvpd`, `extractps`, `pmuldq` |
| a GIF decoder | 43 KB | 148 | 10,669 | 0 |
| `libc++_shared.so` | 1.0 MB | 2,501 | 307,641 | 12 |
| a networking library | 5.7 MB | 14,491 | 734,750 | 4,727 (0.64 %): AES-NI, SHA, ADX, `pclmulqdq`; `roundss`, `movbe`, `blendvps` |

- **Android's x86-64 ABI promises SSE4.2**, so the SSE4.1 instructions are real and must be added. The AES, SHA and
  ADX ones are in the networking library's cryptography; whether they sit behind a CPUID check (which PISCO's CPU
  would fail, as it does for AVX) was not checked. 1,252 AVX instructions there become traps, as in every app.
- **What they ask of the system:** 274 distinct functions for all four (509 imports less what `libc++_shared.so`
  gives the others): the C library for most, 34 of threads, 17 of sockets, 47 of files, and 10 of Android's own
  (`__android_log_print`, `ANativeWindow_*`, `AndroidBitmap_*`). The licence library alone asks for 27, with no
  thread, socket or file among them.
- **Not done:** no lifted code was run. The libraries call Java through JNI, which needs the other half first.

## 2. Dalvik bytecode to C, to wasm

`android-runtime/dex2c/` is a throwaway translator (Python), a 508-line C runtime for the few `java.lang` classes
the fixture needs, and a fixture of our own (50 classes, 152 methods: arithmetic's edge cases, arrays, switches,
static initialisers, every kind of call, exceptions with `finally`, strings, a lambda).

- **The oracle is the JVM running the same classes.** `dex2c/build.sh` compiles the fixture with `javac` and `d8`,
  translates it, compiles the C with PISCO's flags at `-O2`, runs it in Node, and compares: `identical: 104 lines,
  3547 bytes`. Three differences are known and not printed (a cast's message, identity hash codes, the error on a
  second use of a class whose initialiser failed).
- **Its shape:** references live in a frame on a shadow stack in linear memory, where a collector could find them;
  numbers stay C locals. An exception is a pending value checked after each call. Calls go through vtables and a
  searched interface table. There is no collector: the heap only grows.
- **On the app:** 13,306 classes, 82,561 methods; the 78,113 with code all translate (the dex is version 035: no
  `invoke-custom`, no method handles). 129.7 MB of C in 15 s. Of `framework.jar`'s 186,750 methods, 3 fail
  (`invoke-polymorphic`).

**Size and compile time, estimates** from 1,000 classes drawn at random and compiled one by one (6.4 % of the app's
bytecode, 3.3 % of the framework's):

| | App, `-O2` | App, `-Oz` | `framework.jar`, `-O2` | `framework.jar`, `-Oz` |
|---|---|---|---|---|
| wasm code per byte of dex | 2.31 | 1.85 | 1.86 | 1.53 |
| code after linking | about 21 MB | about 16.5 MB | about 48 MB | about 39 MB |
| clang, CPU time | about 850 s | about 745 s | about 1,810 s | about 1,630 s |

**Speed,** medians in milliseconds; all runs give the same checksums:

| | a 16 MB scan for start codes | CRC32 of it | 2 M objects, interface and virtual calls |
|---|---|---|---|
| HotSpot, warmed up | 10.5 | 36.8 | 11.5 |
| HotSpot, interpreter only (`-Xint`) | 148.5 | 291.2 | 463.0 |
| wasm in Node | 12.0 | 39.9 | 81.8 |
| wasm against HotSpot | 1.14 times | 1.08 times | 7.1 times |

- **The object loop's gap is mostly inlining** (HotSpot without it: 33.6 ms), and about 12 ms of it is fresh
  memory, the heap never being reused.
- **App and library must be translated together.** 883 of the app's classes extend the library's (`Enum`,
  `Handler`, `FrameLayout`), so their fields' offsets and vtable slots depend on it.
- **A wasm function already running is never replaced by its optimised version in V8.** A loop in a function
  called once stays on the baseline tier (37 ms against 12 for the scan): a decoder thread's `run()` would.
- **Not tested:** a collector, threads (monitors are null checks), reflection, JNI, the real class library. The
  app's code was translated and compiled, never run.

## 3. The app on the framework, without Android

`android-runtime/robolectric/run.sh <apk>` converts the dex to a jar, and runs the app's own `Application` and
`MainActivity` under Robolectric at SDK 33, with native graphics and **the network cut** (every lookup and
connection fails; none was attempted).

- **It reaches the login screen:** create, start, resume, visible, then 8 s of the main looper, with nothing
  stopping it after the fourth workaround. The picture (960×540, 513 views) shows the logo, the two fields and the
  button as the app draws them on Android.
- **The workarounds:** the GIF library and the licence library, both loaded on the way to the first screen and
  both replaced by stand-ins; a Robolectric fault at SDK 33; and Kotlin's classes, which R8 moved between
  packages, so the app's dex has to be taken whole.
- **What it loaded:**

| | Loaded | Of | |
|---|---|---|---|
| framework classes | 2,822 | 39,356 | 7.2 % |
| their class files | 17.6 MB | 150.7 MB | 11.7 % |
| the app's classes | 1,321 | 13,305 | 9.9 % |
| the app's own package | 451 | 749 | 60 % |

- **Natives:** 114 of the loaded framework classes declare 1,733 native methods: `android.graphics` and its
  subpackages 793, `android.view` 213, `android.media` 192, `android.os` 161, `libcore.io` 134,
  `android.content.res` 93. It is an upper bound for this screen: which were called was not measured.
- **What Robolectric did, that a runtime of ours would do itself:** `java.*` was the host JDK's, not Android's;
  graphics, text and assets ran on its host build of AOSP's native code; resources, the package manager, the
  system services, the looper and the activity's life cycle were its own stand-ins.

## 4. What the app asks of Android

From `android-runtime/census/` (the dex, the manifest, the boot classpath, and the ART profile of the user's own
use of the app):

- **Its code:** 4.15 MB of bytecode. 5.7 % is the app's own; androidx is 32.4 %, Kotlin 12.0 %, Play services
  11.1 %, Material 10.5 %, a media player library 8.7 %. The profile lists 7,533 methods, 9.6 % of them: a lower
  bound on what ran.
- **The framework it names:** 1,283 classes, 7,746 methods, 474 fields; the app's own code 287 classes and 943
  methods. minSdk 19, targetSdk 34.
- **The real framework:** the boot classpath is 42,674 classes, 333,064 methods, 17.8 MB of bytecode and 5,489
  natives. The classes the app could reach by name, followed class by class, are 20,860: a bound too loose to
  plan with, which is why the count of part 3 was taken.
- **The licence library comes first.** A class of the app's loads it in its static initialiser, and a failed load
  ends the app. It gives the service's addresses, signs the login, and checks the SHA-1 of the APK's signing
  certificate, asked of the package manager. It fetches through Java (a class of the app's).
- **The player is a media library's:** streamed and progressive sources, video by MediaCodec only, onto a
  SurfaceView. With no ffmpeg, as on x86-64, audio is MediaCodec's too. Fetches are the platform's
  `HttpURLConnection`.
- **The networking library is optional in the code and was in use:** the profile has it hot.
- **Not used by the app:** WebView, the keystore, WorkManager. Used: SQLite, MediaPlayer, the account manager,
  and what identifies a device (`ANDROID_ID`, `Build.SERIAL`, MAC addresses, Widevine's device id).
- **Reflection is everywhere a framework is:** 186 `Method.invoke` sites, 93 `Class.forName`; views are made by
  name from XML.

## What a runtime would be

| Part | From | State after the spike |
|---|---|---|
| the app's dex, the framework's and the class library's, as C | a dex front end beside the lifter's | translation shown; a collector, threads, reflection, JNI not started |
| the app's libraries | the x86-64 lifter | read; a shared-object front door and SSE4.1 to add |
| bionic's functions (274) and JNI's | the runtime, as `msvcrt.c` is for Windows | not started |
| the class library's natives (core-oj 583, core-libart 324, ICU 66, conscrypt 294) | the runtime | not started; nothing measured |
| graphics and text natives (about 800) | AOSP's own native code built for wasm (Skia has a wasm build), or written on the GPU ring | not tried: the largest unknown |
| resources, the package manager, the activity's life cycle, input, services | the runtime | Robolectric's stand-ins show the list |
| MediaCodec, AudioTrack, SurfaceView | the hosts: WebCodecs in the page, the mixer, the GPU ring | not tried here; Undroid decodes video with WebCodecs at 30 frames a second |
| sockets and TLS | the hosts' network, as the Microvm runtime's | not tried |

## Rungs

1. **The licence library, lifted and called:** the lifter's front door for a shared object, the SSE4.1
   instructions, a JNI table of the runtime's, bionic's 27 functions; its functions answer in Node as they do on
   Android (the oracle: the same calls on an Android device).
2. **The class library boots:** the dex front end in Rust with a collector and threads; AOSP's `java.*` translated;
   a program of our own using collections, strings, threads and files prints what ART prints.
3. **A first picture:** an APK of our own (a text and a button), the framework translated, resources read, the
   graphics natives; its picture against Android's.
4. **The app's login screen in the page,** against Android's, typed into.
5. **Signed in:** the network, the licence library live, the screen after the login.
6. **Its media plays:** MediaCodec on WebCodecs, AudioTrack, at 30 frames a second, as in Undroid.
7. **The networking library,** if wanted: its 36 natives on the browser's own, or the library lifted.

Rungs 2 and 3 hold the two unknowns that decide the cost, and each can be a spike of its own before it is built.

## Not measured

- Any lifted or translated code of the app running.
- Which framework natives the login screen calls; anything past the login screen.
- The class library on the translator; a collector's cost; threads.
- AOSP's graphics code built by wasi-sdk.
- How long any rung takes.
