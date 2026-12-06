# 0010 — The launch intro opens every run

**Status:** decided · **Date:** 2026-12-06 · **Raised by:** agent (decision card
[#65](https://github.com/baldie/Robotech/issues/65)) · **Decided by:** David, verdict **A**

## Decision

Beats 1–3 of the thin slice (title and load, the Veritech on the Prometheus's
deck, the catapult launch) are the **default opening** of the game. Until now
they ran only with `?intro=1` and a run started in free flight.

`?intro=0` skips them and spawns straight into free flight, as the game used to.
It is the debug path, not a player option.

## Why

The card's recommendation, which David took:

- The spec puts awe in beat 2, where it is cheapest: the SDF-1 towering over the
  parked fighter before the player has touched anything.
- A key, click or tap launch is a real user gesture, so the music starts on it.
  Without the intro, music tried to autoplay, which browsers refuse, and so
  waited for the player's first click or key.
- The cost is about 6 s before control (one press, the 4 s deck shot, ~2 s of
  catapult). The card judged that short enough to try in play before building a
  skip (option C).

## What it changes

| | Before | After |
|---|---|---|
| A friend's first screen | the game, already flying | the title, then *Click or press Space to launch* |
| Time to control | ~0 s | one press + ~6 s |
| Music | autoplay refused, so first click or key | the launch press |
| Instant replay | respawn in free flight | restart from the deck (no title) |
| Release boot check | flies at once | presses Space, waits for free flight, then flies 30 s |

## Keeping play cheap (constitution §7)

`?intro=0` is the fast reload for anyone working on flight. It also keeps the
old behaviour one URL away if the intro turns out to cost more in play than it
read on the card: reversing this decision is a one-line default in
`introEnabled` (`src/core/intro/launch.ts`), plus this record.

## Not decided here

- **A skip** (the card's option C). Revisit after playing it; it would be a new
  card.
- **Where the catapult sits.** It depends on the SDF-1's scale (#79, open);
  moving it is #93.
