# World evidence for the Invid colony

What happens in the Earth town, written down each tick so that its Invid can notice it
(#4052; the design is [`colony-v2.md`](colony-v2.md), sections 2 and 9). The code is
`src/core/earth/colony/`. Only a tool can put it in a run, with `withColony(rules)`: no
link and no menu row does. With it on, the Invid still act exactly as they do without,
because nothing reads what they sensed yet (#4059).

```
npx tsx tools/invid/swarm/colony.inject.ts --town 5 --scouts 5 --ticks 180
npx tsx tools/invid/swarm/colony.inject.ts --town 5 --scouts 5 --ticks 180 --script my-events.json
npx vitest run src/core/earth/colony tools/invid/swarm/colony.inject
```

The first prints one JSON line: the revision, the command, what happened, how much was
sensed and dropped, and a digest of the final run. The pilot fires three shots. A
`--script` is a list of `Injected` (`colony.inject.ts`): a `Fact` without its `source`,
and the ledger tick it happens on.

## The tick contract

1. Tick `t` steps as it always did. Every older path answers when it always did: the 30 m
   Protoculture pulse, a Soldier's hearing, a Shock Trooper's shakes, `shotFrom`.
2. `sealed` is the last thing `stepRun` does, after the mines, the glass, the cars that
   blow, the birds and everything else that can happen in a step. It is the only call
   core/run makes.
3. Each producer reads the finished step and reports `Fact`s. The ledger makes one
   `Occurrence` of all the facts with one key, gives it the id `[tick, slot, ordinal]`,
   and applies the caps. The order of the reports never matters.
4. Each Invid is told at once what it could sense, by its own pose and the world as tick
   `t` left them. That is `Scout.senses`, on its own record.
5. Tick `t+1` can go by `Scout.senses`. The seal at the end of `t+1` replaces them.

| Case | What happens |
|---|---|
| The world is held (MIA, the victory stamp, a cutscene, the biome card) | The ledger does not move: nothing ages, happens or is lost. Its clock is its own count of ticks |
| A new run | There is no ledger until its first tick, which is 1 |
| Another wave | What waited, the patches and everyone's senses are cleared. The count and `dropped` go on |
| An Invid gone, or another under its id | The senses are on the record, so they go with it |
| A shared world, and the opening | Off: the step comes back untouched |
| An Invid's own doing (`Fact.by`) | It is not told of it |

A run goes on the same from JSON at any tick.

**No second alert.** Nothing here writes `alert`, `told` or anything else an Invid acts
on. A cue that an older path has answered already is marked `echo`: show a reaction to
it if you like, but alert nobody again.

**Read your own.** `stepScout` is handed the other Invid's whole records. An Invid may
read its own `senses` and never another's.

## What an Invid is given

`project` is handed the `Cue` and not the `Occurrence` round it, so it has no id, source,
key or cause to pass on. What comes out (`Sensed`) is the ways it came, a rough place, a
strength in hundredths and an age:

- seen: a spot on a 4 m grid. Protoculture: on an 8 m grid.
- heard, or felt in the ground: one of sixteen directions, and no distance.

A shot is two occurrences, at the muzzle and at the strike, and neither has a word of the
other. One occurrence is one `Sensed`, however many ways it came.

`acuityOf` is a stand-in until #4058: an ordinary Scout has its own eyes (70 m, its cone,
walls and the dust) and its sense of Protoculture, and is deaf. No other caste senses
anything here.

## The registry

`SOURCES` holds the slots. Add at the end only: a slot is part of an id.

| Slot | Source | Reported today | Whose |
|---|---|---|---|
| 0 | `weapon` | `hand:muzzle`, the hand blaster going off | here; the rest #4057 |
| 1 | `impact` | `hand:strike`, a wall or the ground; `pane:<id>`, a window it broke | here; the rest #4057 |
| 2 | `blast` | nothing yet: mines, missiles, cars | #4057 |
| 3 | `collapse` | nothing yet: a house coming down | #4057 |
| 4 | `trail` | nothing yet: dust, smoke | #4056 |
| 5 | `life` | nothing yet: birds going up, one of theirs falling | #4056 |
| 6 | `script` | whatever a tool says | `colony.inject.ts` |

| Cue | Flash | Sight | Sound | Pulse | Told already (`echo`) |
|---|---|---|---|---|---|
| `hand:muzzle` | 0.6, 60 m | | 0.6, 45 m | 0.6, 30 m | pulse, sound |
| `hand:strike` | | 0.4, 35 m | 0.3, 20 m | | |
| `pane:<id>` | | 0.6, 50 m | 0.6, 40 m | | |

Each is a strength on top of it and the distance at which it is nothing. The 45 m and the
30 m are the game's own (`HEARS.shot`, `BLASTER.ping`). The others are starting guesses.

An empty press is nothing. A round spent in the air is only `hand:muzzle`, and so is one
that hits an Invid, which knows by its own path. The Cyclone's saddle and armour guns are
not reported yet (#4057).

**To add a source**, write a `Producer` in a file of its own and put it in `PRODUCERS`
(`src/core/earth/colony/index.ts`). It goes by the step's own facts and never by a camera,
a particle, a sound or a graphics setting. Give one physical thing one `key` whoever
reports it, so that a window the blaster and the glass both speak of is one occurrence.

## Room

| What | Most | Kept first |
|---|---|---|
| Occurrences of this tick and those yet to happen (`delay`) | 64 | can hurt, then stronger, then newer, then the lower id |
| Patches that stay to be seen (`life`) | 16 | can hurt, then stronger, then the one there longest |

Two differences from the letter of the spec, both for patches:

- **The one there longest wins a tie, not the newer.** A steady emitter reports every tick.
  If newer won, one pushed out would come back next tick as the newest of all, push out
  another, and look like a new event each time.
- **A patch with no room is told of only if it also went off** (a flash, a sound, a pulse
  or a shake). A bang is never lost for want of room for its smoke.

`dropped` counts every report there was no room for, by source, over the run.

A patch never moves. Reported again under its key while it is still there, it is renewed
in place and is the same episode; reported after it has gone, it is a new one.

## Before a game can turn it on (#4065)

`run.colony` holds the exact causes. A page is sent its run through `core/net/view.ts`,
so add `colony` to `KEPT` there first, and take `senses` off the Scouts sent.
