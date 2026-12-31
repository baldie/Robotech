# How an order looks

What whoever gives an order shows, and whoever gets it (#4060; the design is
[`colony-v2.md`](colony-v2.md), sections 5 and 9). It is only drawn: orders go by
`invidOrders.ts` as they did, on the same ticks. It shows where the colony keeps a mind
([`colony.curiosity.md`](colony.curiosity.md)), in a game by `?colony=reference` ([`colony.mode.md`](colony.mode.md)). Everywhere
else each body is held just as before.

```
npx tsx tools/invid/swarm/colony.signals.ts --scene delivered
npx tsx tools/invid/swarm/colony.signals.ts --scene overruled --town 11
npx vitest run tools/invid/swarm/colony.signals src/core/earth/colony/signals src/render/city/regard src/render/invidPoses
npm run build && npm run shot -- invid-orders-royal --no-hud --frames 5 --every 20
```

Scenes, one of each kind in a real street and nobody there: `delivered`, `muted`, `mid-call`,
`after-order`, `overruled`, `seen`, `hidden`. The command prints what each Invid showed, from
which tick to which, the way to it, and when its body faced it. Never upload the pictures.

## What was there before

- **Soldier.** Its arm goes up with a light at the fist, then level. Level was straight ahead of
  its body, not at the place, and for 0.35 s.
- **Royal.** Its call and its point were the same arm held out. One that sent them to look
  (`sends`) dropped its arm as it said where, and never pointed.
- **Whoever is called** turned its whole body (core's) and showed no more. With its leader down
  it stood and turned from side to side, the same.

## What it shows now

| Record | `signalOf` | Soldier | Royal | Shock Trooper, up | Enforcer |
|---|---|---|---|---|---|
| Arm up | `calls` | as before; its eye on the place | arm straight up, hand open | | |
| The order given | `points`, for 1 s, a Royal for as long as it holds it | arm on the place | arm on the place, down to it from the air | | |
| `told` `call` | `called` | eye, then head, to its caller; arms straight | takes no orders | eye, then shell; claws drawn in | eye, then shell, slowly; claws open |
| `told` `go` | `sent` | to the place for 0.9 s, then as it goes | | the same | the same |
| `told` `lost` | `lost` | head down, eye dim, looks both ways | | claws hang | sinks a little |

What it notices (`expressionOf`) goes by the same eye and head: a look for `uncertain`, one and
then the other for `torn`, a recoil for `startled`. Falling, a blow, a shot, the claw, shields,
pods, flight (but a Royal's), a doorway and the Regis come first.

**Buried**, a Shock Trooper shows nothing: the ridge over it goes where it goes, and that is all
there is to see. No new tell.

## For a Scout's poses (#4061, #4065)

`followSignal(was, scout, ms)` in `src/core/earth/colony/signals.ts` works for a Scout as for the
rest; nothing else is needed. Keep what it returns for the body and hand it back next frame.

| | When (ticks from the arm going up) |
|---|---|
| `called`, `at` its caller | 0 |
| `sent`, `at` the place or what it watches | 67: the tick of the order |
| `lost`, no `at` | from its leader's fall, 78 ticks |

- `since` is how long it has been at it. `ms` starts again each time a Royal repeats itself, twice
  a second: do not time a pose by that.
- `expressionOf` is null all the while: an order comes first.
- A Scout's eye goes to its caller, then to the place for 0.9 s, then looks each way once if its leader
  falls (`src/render/city/scoutMien.ts` `ordered`, #4065). Not with its claw up, in the air or with you in sight.
- `shownOf(steps)` gives the same as a list, with the tick its body came round (`faced`).

## A gesture is no order

`muted` has the same Soldier in plain view doing the very same, tick for tick, and nobody is
told, alerted or moved by it. Nothing in core that decides reads `signals.ts` or
`expression.ts`; a test fails if anything starts to.

## Known gaps

- A Soldier under a Royal's order finishes the point it had begun, now at the Royal's place. That
  is core's, as before; its order reaches nobody.
- A Soldier running from a falling house within a second of an order may still have its arm out.
- All angles and times are guesses.
