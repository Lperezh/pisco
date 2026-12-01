# SPDX-License-Identifier: GPL-2.0-or-later
# oracle.py: an Atari 2600 cartridge on Stella, as the reference PISCO's runs of it are compared with. Stella runs
# through Farama's Arcade Learning Environment (ale-py, GPL-2.0-only: a tool, never linked; tools/setup-toolchain.sh
# stella installs it in ~/tools/ale-venv). Run it with that venv's python, isolated (-I).
#   oracle.py play <rom> <frames> <seed> <ram.txt> <keys.json>
#       plays the cartridge for <frames> frames: 60 frames of nothing, then joystick moves and the button held for 1
#       to 40 frames each, chosen from <seed> (the same seed, the same game; seed 0: nothing at all). Writes Stella's RAM at each frame
#       (128 bytes as hex, a line a frame, up to the game's end, where ALE stops) to <ram.txt>, and the same play as
#       key presses for web/run-node.mjs's SW_KEYS to <keys.json>
#   oracle.py compare <ram.txt> <pisco.log>
#       sets the RAM PISCO logged (SW_TRACE=3: `ram <frame> <hex>` at the end of each VSYNC) against Stella's,
#       frame by frame; exits 1 at the first frame that differs, saying which bytes
# How the two runs line up. ALE powers the console on and holds RESET before its first frame; PISCO is given F2
# (RESET) for frames 64 to 67 (PLAY_RESET, RESET_FRAMES), and Stella's frame i is then PISCO's frame i + 69
# (FRAME_OFFSET, as `ram <frame>` numbers them). A key given at a frame's time is read when that frame has been
# presented and steers the game's next one, whose RAM is logged when its VSYNC ends: it is given KEY_LEAD frames early.
import json, random, sys

PLAY_RESET, RESET_FRAMES, FRAME_OFFSET, KEY_LEAD, LEAD = 64, 4, 69, 2, 60
MS = lambda frame: frame * 16667 // 1000   # SW_CLOCK=16667: a frame's time in ms

def play(rom, frames, seed, ram_path, keys_path):
    from ale_py import ALEInterface, Action
    keys = {Action.NOOP: [], Action.RIGHT: ["ArrowRight"], Action.LEFT: ["ArrowLeft"], Action.UP: ["ArrowUp"], Action.DOWN: ["ArrowDown"],
            Action.FIRE: ["Space"], Action.RIGHTFIRE: ["ArrowRight", "Space"], Action.LEFTFIRE: ["ArrowLeft", "Space"]}
    r = random.Random(seed); acts = [Action.NOOP] * LEAD
    while len(acts) < frames: a = r.choice(list(keys)) if seed else Action.NOOP; acts += [a] * r.randint(1, 40)
    acts = acts[:frames]
    ale = ALEInterface(); ale.setInt("random_seed", 0); ale.setFloat("repeat_action_probability", 0.0)
    ale.loadROM(rom)
    played = 0
    with open(ram_path, "w") as f:
        for a in acts:
            ale.act(a); f.write(bytes(ale.getRAM()).hex() + "\n"); played += 1
            if ale.game_over(): break
    ev = [[MS(PLAY_RESET), "F2", 0, 1], [MS(PLAY_RESET + RESET_FRAMES), "F2", 0, 0]]; held = set()
    for i, a in enumerate(acts[:played] + [Action.NOOP]):
        want, t = set(keys[a]), MS(i + FRAME_OFFSET - KEY_LEAD) + 1
        ev += [[t, k, 0, 0] for k in sorted(held - want)] + [[t, k, 0, 1] for k in sorted(want - held)]
        held = want
    json.dump(ev, open(keys_path, "w"))
    print(f"stella: {played} frames{' to the game over' if played < frames else ''}; pisco runs {played + FRAME_OFFSET + 1} frames")

def compare(ram_path, log_path):
    stella = [bytes.fromhex(l.strip()) for l in open(ram_path) if l.strip()]
    ours = {}
    for l in open(log_path, errors="replace"):
        p = l.split()
        if len(p) == 4 and p[0] == "pisco:" and p[1] == "ram": ours[int(p[2])] = bytes.fromhex(p[3])
    for i, want in enumerate(stella):
        got = ours.get(i + FRAME_OFFSET)
        if got is None: print(f"pisco logged no RAM for frame {i + FRAME_OFFSET} (Stella's {i})"); sys.exit(1)
        if got != want:
            diff = ", ".join(f"{0x80 + k:02x}: {want[k]:02x} on Stella, {got[k]:02x} here" for k in range(128) if got[k] != want[k])
            print(f"the RAM differs from Stella's at its frame {i} (PISCO's {i + FRAME_OFFSET}): {diff}"); sys.exit(1)
    print(f"{len(stella)} frames, the RAM Stella's at every one")

if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["play"] and len(a) == 6: play(a[1], int(a[2]), int(a[3]), a[4], a[5])
    elif a[:1] == ["compare"] and len(a) == 3: compare(a[1], a[2])
    else: print(__doc__ or "usage: oracle.py play <rom> <frames> <seed> <ram.txt> <keys.json> | compare <ram.txt> <pisco.log>"); sys.exit(2)
