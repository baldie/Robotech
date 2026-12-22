# 0001 — Platform and tech

**Status:** decided · **Date:** 2026-12-04 · **Decided by:** David

## Decision

Robotech is a single-player 3D roguelite that runs in the browser.

| Concern | Choice |
|---|---|
| Engine | Babylon.js |
| Build | Vite + TypeScript |
| Hosting | Vercel |
| Distribution | A URL shared with friends |
| Commercial | No — the game uses the Robotech IP |

## Options considered

| Option | Trade-off |
|---|---|
| **Babylon.js** (chosen) | Batteries included, TypeScript-native, good docs. Less ubiquitous than Three.js. |
| Three.js | Capable and widely known, but more scaffolding to write before anything is playable. |
| Unity WebGL | Known quantity from PocketSquire, but heavy download and a slow browser iteration loop. |

Native desktop and mobile builds were rejected alongside. The browser is the point.

## Consequences

- No storefront, no submission review, no monetization, no install step. The
  entire category that consumed roughly 25% of PocketSquire does not exist here.
- A friend clicks a link on an unknown device and is playing within seconds.
  Treat that as a hard design constraint, not an aspiration.
- Robotech canon becomes an external authority that agents can get wrong. See
  `Canon.md`.
