# Robotech

**Read the constitution first. It is binding and it is short.**

@CONSTITUTION.md

## Where things live

| Path | What it holds |
|---|---|
| `CONSTITUTION.md` | Principles, authority, product direction. Binding. |
| `Canon.md` | Robotech world facts. Check before naming or inventing anything. |
| `Decisions/` | Numbered records of decisions already made. |
| `CutList.md` | Everything cut, deferred, or shipped disabled, and why. |
| `Robotech.kanban.md` | The board. Shared memory for parallel agents. |
| `docs/superpowers/specs/` | Design docs. |
| `Artifacts/` | Reference material, including the PocketSquire retrospective. |

## Mechanics

| Command | What it does |
|---|---|
| `npm run dev` | Dev server, **always** `http://localhost:5173` |
| `npm run preview` | Serves `dist/`, **always** `http://localhost:4173` |
| `npm run build` | Typecheck, then Vite build into `dist/` |
| `npm test` | Vitest once. `npm run test:watch` to watch |
| `npm run assets` | Rebuilds `public/assets/` from `assets/source/` |
| `npm run assets:verify` | Fails if the committed output has drifted |
| `npm run credits:verify` | Fails if the build does not serve `CREDITS.md` and link it |
| `npm run ci` | The whole gate, in the order CI runs it |

**Never pass `--port`.** Both ports are pinned with `strictPort` in
`vite.config.ts`, so a run either gets its own port or fails. That is
deliberate: a new port is a new origin, and a new origin costs David a browser
permission grant by hand. This repo collected six orphaned servers in two days
before the ports were pinned.

**Stop the server you start.** If a port is stuck, Vite names the holder —
`Found another Vite dev process for this project at … (PID 1234)` — or use
`netstat -ano | findstr :4173`, then `taskkill /PID <pid> /F`.

`npm run dev` and `npm run preview` clear a stale server of **this repo's** off
the port first, and refuse anything else: 5173 is Vite's universal default, so a
node there may belong to another project. It identifies ours by the repo path on
the holder's command line, which is why `tools/dev-server.mjs` launches Vite by
absolute path. If it refuses, it prints the PID — `taskkill /PID <pid> /F` is
then your call, not its.

**The board is edited with `python .claude/skills/kanban/kanban.py`, never by
hand.** See the `kanban` skill. Decisions needing David go in the `Needs David`
column with a write-up in `Decisions/`.

**This file churns. `CONSTITUTION.md` does not.** Put operational detail here;
leave the principles where they are.
