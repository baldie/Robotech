# 0003 — Hosting and domain

**Status:** decided · **Date:** 2026-12-04 · **Decided by:** David · **Address changed:** 2026-12-24

## Change: robocross.vercel.app (2026-12-24)

David chose **`robocross.vercel.app`** as the game's address on
[#2874](https://github.com/baldie/Robotech/issues/2874), to match the name the
game ships under, **Robocross: City Adrift**
([#2161](https://github.com/baldie/Robotech/issues/2161)). It costs nothing and
needs no DNS. The work is
[#2767](https://github.com/baldie/Robotech/issues/2767).

- `robotech.baldie.ai` stays up, and the multiplayer server accepts both
  addresses (`src/server/origins.ts`).
- The old address redirects to the new one, keeping path and query. The page
  does it, not Vercel, because only the page can read the saves a browser keeps
  for the old address. It passes them on in the link's `#` part; the new address
  checks them, takes them once, and never overwrites a save it has.
- Cannot move: the browser's own permission grants, and a seat held in a
  multiplayer world that was open in the tab.
- Hosting is unchanged: the same Vercel project and the same deploys.

The rest of this record is the original decision. Its address is superseded;
its hosting still holds.

## Decision

The game is served from **`robotech.baldie.ai`**, a subdomain of a domain David
already owns and was not otherwise using.

Deployment is Vercel's Git integration against `github.com/baldie/Robotech`:
every push to `main` builds and deploys. `vercel.json` pins the build command,
the output directory, and the security headers.

## Options considered

| Option | Trade-off |
|---|---|
| **`robotech.baldie.ai`** (chosen) | Leaves the apex free for whatever `baldie.ai` becomes, and reads naturally as one project among several. Trivial to change. |
| `baldie.ai` apex | Spends the whole domain on one fan project, and is awkward if a personal site is ever wanted there. |
| Stay on `*.vercel.app` | Zero setup, but the URL is the thing handed to friends, and an opaque deploy URL is a worse thing to hand them. |

## Consequences

- The URL is the product. The "click a link and be playing in seconds" bar in
  `CONSTITUTION.md` §4 is measured against this address on a cold cache.
- A named personal domain is more discoverable than an opaque deploy URL, and
  this project is IP-derived. David was told and chose the domain anyway, for a
  non-commercial thing shared with friends. Do not relitigate it.
- Pushing to `main` is publishing. Treat it accordingly.
