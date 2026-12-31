# World evidence for the Invid colony

What happens in the Earth town, written down each tick so that its Invid can notice it
(#4052; the design is [`colony-v2.md`](colony-v2.md), sections 2 and 9). The code is
`src/core/earth/colony/`. Only a tool can put it in a run, with `withColony(rules)`: no
link and no menu row does. With it on, the Invid still act exactly as they do without,
because nothing reads what they sensed yet (#4059).

```
npx tsx tools/invid/swarm/colony.inject.ts --town 5 --scouts 5 --ticks 180
npx tsx tools/invid/swarm/colony.inject.ts --town 5 --scouts 5 --ticks 180 --script my-events.json
npx vitest run src/core/earth/colony tools/invid/swarm/colony.inject tools/invid/swarm/colony.produce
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
| 0 | `weapon` | The player's guns and missiles going off | #4052, #4057 |
| 1 | `impact` | Their rounds on a wall or the ground; any window breaking | #4052, #4057 |
| 2 | `blast` | Missiles bursting, mines, cars | #4057 |
| 3 | `collapse` | A house coming down | #4057 |
| 4 | `trail` | nothing yet: dust, smoke | #4056 |
| 5 | `life` | nothing yet: birds going up, one of theirs falling | #4056 |
| 6 | `script` | whatever a tool says | `colony.inject.ts` |

### From source to event

Each row is a fact the step already told (`RunStep`), read once the step is done. A
strength is what it is on top of it; the distance is where it is nothing.

| What happens | Read from | Key | Flash | Sight | Sound | Pulse | Shake | Told already (`echo`) |
|---|---|---|---|---|---|---|---|---|
| Hand blaster fired | `blaster.shot`, `.ping` | `hand:muzzle` | 0.6, 60 m | | 0.6, 45 m | 0.6, 30 m | | pulse, sound |
| Saddle gun fired | `blaster.shot`, `.saddle` | `saddle:muzzle` | 0.6, 60 m | | 0.6, 45 m | | | sound |
| Armour gun fired | `armour.shot` | `armour:muzzle` | 0.8, 90 m | | 0.7, 90 m | | | sound |
| Armour missiles leaving, all of one step | `armour.launched` | `armour:launch` | 0.6, 70 m | | 0.6, 60 m | | | |
| A round of the first two on a wall or the ground | `shot.lands`, `.to`, `.travelMs` | `hand:strike`, `saddle:strike` | | 0.4, 35 m | 0.3, 20 m | | | |
| A round of the armour's there | the same | `armour:strike` | | 0.5, 45 m | 0.4, 30 m | | | |
| Windows going from whole to broken, by anything: one for each house a step | `glass.broke` | `pane:<id>`, the nearest to the hit | | 0.6, 50 m | 0.6, 40 m | | | |
| A missile bursting, on an Invid or not | `armour.bursts` | `missile:<place>` | 1, 150 m | 0.8, 100 m | 1, 150 m | | 1, 150 m | sound, shake |
| A mine | `mines.blew` | `mine:<id>` | same | same | same | | same | sound, shake |
| A car that was driven | `carBlasts` | `car:<id>` | same | same | same | | same | shake |
| A car of the street's | `street.blasts` | `parked:<id>` | same | same | same | | same | shake |
| A house starting down | `ruins.events`, `fall` | `house:<id>` | | 1, 120 m | 1, 150 m | | 1, 150 m | |

The game's own numbers are how far a gun and a blast are heard (`HEARS`), a blast is felt
in the ground (`SHAKES.blast`) and the blaster is felt (`BLASTER.ping`). The others are
starting guesses. Blasts and falls can hurt, so they are kept first.

- **An origin and an impact are two.** The impact comes when the round gets there
  (`delay`, from `travelMs`), and glass when the first pane goes (`Break.at`).
- **Nothing for nothing.** An empty or overheated press has no shot. A round spent in the
  air, or into an Invid, is the muzzle alone: that Invid knows by its own path (`shotFrom`).
  Glass already broken is not in `glass.broke` again.
- **A round that breaks the window it struck is the window**, and not a strike as well. A
  blast beside a house and that house's windows are two things, in two places.
- **Chains.** A mine set off by a car or a mine goes off on a later tick, as one of its own.
- **A car is not marked as heard**: no older path tells a Soldier of one. Only a Shock
  Trooper under the ground has felt it.
- **An Invid is not told of a window its own shot broke** (`Fact.by`): a Soldier's laser,
  an Enforcer's beam coming on, and discs, by who let them go.
- **A house is placed 2 m over its roof**, since its own walls hide its middle. One stood
  right under it does not see that.

### Not reported

| What | Why |
|---|---|
| Invid lasers, discs, beams and missiles: fired, landing on a wall, or bursting | Not among this ticket's sources. What they break or blow up is reported |
| Windows broken by a Royal Command Battloid's missiles, as its own doing | The step does not say whose missile it was, so it is told of them as anyone is |
| Who set off a car | The step has its kind (`who`) and not its id |
| Windows with `?glass=off` | Nothing breaks: the round is a strike |
| A house's rumble before it falls | An older path answers it already (`shakenBy`) |
| A round or a blade on an Invid's body, one of them falling | #4056 has losses |
| Smoke, dust and rubble after | #4056. All here have no `life`: over at once |
| Things ridden or kicked over, the Cyclone hitting a wall | No ticket yet. A window it goes through is reported |
| A thrown cell cracking | The older pulse tells it (`pulsesOf`) |
| The Veritech's guns and missiles, the beacon, a Zentraedi's fire | None of it is in the Earth town |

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
