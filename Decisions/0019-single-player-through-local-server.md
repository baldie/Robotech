# 0019 — Single player runs through a local server

**Status:** decided · **Date:** 2026-12-11 · **Decided by:** David, on a call
(recorded by Scout in [#835](https://github.com/baldie/Robotech/issues/835)) ·
**Recorded:** 2026-12-13, in the PR that lands #835's first slice

**Amended:** 2026-12-23 by David, for [#2811](https://github.com/baldie/Robotech/issues/2811): the local transport is the same-thread server; the Web Worker is gone. See below.

## Decision

Single player is a client talking to a server, as in Quake 3's listen server.
The only difference from multiplayer is where the server runs: in single
player a small local copy runs inside the player's browser, so no hosted server
has to be up for anyone to play, and every single-player session exercises the
whole network path.

- **One authoritative sim.** A server module in `src/core` (engine-free,
  Decision 0002) owns the world and steps it on the fixed 60 Hz tick
  (`core/loop.ts`, `stepRun` in `core/run.ts`). The client sends input,
  predicts its own craft, and draws. Nothing that changes the rules lives only
  on the client.
- **One message protocol.** Plain input records in; snapshots or deltas and
  typed events out. The same messages in single player and multiplayer
  (`src/core/net/messages.ts`).
- **A pluggable transport.** Locally a Web Worker's message channel; hosted, a
  WebSocket to one Node server reusing the same module. A same-thread loopback
  stays for debugging and tests.

## Why

David: each change and improvement is made in one place, not once for single
player and again for multiplayer.

## Consequences

- Loop features follow #813's rule (state in core, fixed tick, render only
  reads, effects listen to core events), recorded in `CLAUDE.md`. Its input
  records and core events are these messages.
- Behind Options > Experimental (`?netloop=on`) until David plays it; today's
  in-page loop stays the default until then, and is deleted once he calls it.
  He called it on #1176 (2026-12-13): the local-server loop is the only path,
  the in-page step path and the switch are gone (same-thread loopback).
- The worker loads only core, never Babylon. Phone performance is measured on
  a real phone (#795's harness) before the switch defaults on.
- Pause, and any save, are designed once, on the server side.
- Works offline, with no install: nothing new for a friend opening the link
  (constitution §4).

The slices and their risks: `docs/superpowers/plans/2026-12-13-835-local-server.md`.

## Amendment, 2026-12-23: no Web Worker

Single player could run its server in a Web Worker behind Options >
Experimental, "Run the game in the background" (`?netpipe=worker`, #2432).
David had kept it on [#2765](https://github.com/baldie/Robotech/issues/2765),
and reversed that in chat, answering
[#2811](https://github.com/baldie/Robotech/issues/2811):

> "I agree. It's not worth the downsides. We gave it a fair shake. I reverse my
> previous ruling. Let's cut it please and close out related tickets"

- **No clear gain on his phone.** Four frame captures, two off/on pairs in
  opposite orders: the run flown first won both times.
- **It cost something.** On an emulated phone, about 80 to 100 MB more memory,
  and foes that stood still for the first 2 to 4 seconds (#2768).
- **Two ways to keep working.** Every change to the core had to hold on both
  paths, for an option almost nobody would turn on.

So the local transport is the same-thread server (`core/net/transport`
`createLoopback`), for play as well as tests, and the lines above about a
worker no longer apply. The decision itself stands: single player is a client
of a local server, with one protocol and one sim. Co-op is untouched, its
SharedWorker (`render/mp/room.worker.ts`) included.

The code is in git history before the PR that closes
[#2847](https://github.com/baldie/Robotech/issues/2847).
