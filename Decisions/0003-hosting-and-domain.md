# 0003 — Hosting and domain

**Status:** decided · **Date:** 2026-12-04 · **Decided by:** David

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
