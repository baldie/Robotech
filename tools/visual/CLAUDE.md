# tools/visual

The visual check and its baselines. The root `CLAUDE.md` and `CONSTITUTION.md`
still apply.

A Windows render differs from the Linux baselines only in the HUD's system
fonts; the 3D is byte-identical. Shots step a fake clock frame by frame
(`tools/visual/capture.ts`), so the game needs no capture switch. The `phone-*`
shots (#1430) have no committed baselines: they are rendered and checked for
errors and touch-control layout.

## Commands

| Command | What it does |
|---|---|
| `npm run visual:update` | Rewrites this machine's baselines from `dist/` |
| `npm run visual:accept [run-id]` | Takes the finished CI renders of this commit (HEAD, this repo only) as the committed Linux baselines |

**A red `visual` job blocks the merge**, the same as a red `ci`, unless the same
PR commits accepted baselines and the PR shows the expected | actual | diff images
for the change. Every shot failing at once on HUD text, with no change to the
UI, usually means the runner image changed its fallback font: accept, and say so
in the PR.

**Slow loads** (#3898). A shot whose only trouble is a load that did not settle
in 8 s (`late` in `capture.ts`) is taken once more in a fresh page; a second
timeout stays red. A picture that differs or any other console error is never
retried. The log and a warning on the job name every retried shot: one that
keeps turning up needs a faster scene, not a longer wait.
