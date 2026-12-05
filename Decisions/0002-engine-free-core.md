# 0002 — An engine-free core

**Status:** decided · **Date:** 2026-12-04 · **Decided by:** Claude, with David's
PocketSquire retrospective as the basis

## Decision

`src/core/` contains game logic and imports nothing from Babylon.js. Rendering,
input, and anything else engine-shaped lives in `src/render/`. The boundary is
enforced by an ESLint rule, not by convention.

```
src/core/     plain TypeScript. Runs in node. No @babylonjs imports.
src/render/   Babylon.js. Knows about core; core does not know about it.
src/main.ts   wires the two together.
```

## Why

The retrospective names the equivalent call on PocketSquire — a Unity-free core
with `noEngineReferences: true` — as *"the best architectural call of the
project."* It produced testable plain objects and let the balance simulator
reuse real game code with zero drift.

The same reasoning applies here and the cost is near zero while the directory
is empty. Retrofitting it later means untangling every place rendering reached
into logic.

## Consequences

- Core logic is testable in plain vitest with no browser or WebGL. The fixed-
  timestep accumulator in `src/core/loop.ts` is the first example.
- If a simulator is ever built, it can run the real game logic rather than a
  reimplementation of it. The retro is clear that a simulator has a hard
  ceiling — see `CONSTITUTION.md` §6 — but drift between sim and game is a
  separate and avoidable failure.
- An agent that needs Babylon inside `src/core` has found a design problem, not
  a lint problem. Move the code to `src/render` rather than disabling the rule.

## Not decided here

Whether to build a simulator at all. That stays open — the retro lists it among
David's unresolved questions for the next project.
