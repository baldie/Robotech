# assets

Rules for the asset pipeline, audio and Git LFS, moved here from the root `CLAUDE.md` (#1422). The root
file and `CONSTITUTION.md` still apply.

## Commands

| Command | What it does |
|---|---|
| `npm run assets` | Rebuilds `public/assets/` from `assets/source/` |
| `npm run assets:verify` | Fails if the committed output has drifted |
| `npm run audio:add -- <file> [name]` | **All new audio comes in through this** (#1187). Copies the file (never moves it) into `assets/audio/sfx/` as the WAV master, registers it as a one-shot in `tools/audio/sfx-loops.ts`, then runs `audio:sfx` for it alone: silence trimmed at both ends (a hand-written `trim` wins; loops and `autoTrim: false` clips are left whole), encoded at the current settings (`tools/audio/encode-settings.ts`), the container squeezed losslessly, and a size report printed. Needs ffmpeg on PATH |

## Git LFS detail

A test that reads an LFS file is a `*.bake.test.ts`, wherever it
lives. Worktrees share their clone's LFS store (`.git/lfs`), so a pull in
David's checkout serves every worktree made from it with no download. Never
turn on Vercel's Git LFS setting: the build does not need it.
