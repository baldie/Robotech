# World evidence for the Invid colony

What happens in the Earth town, written down each tick so that its Invid can notice it
(#4052; the design is [`colony-v2.md`](colony-v2.md), sections 2 and 9). The code is
`src/core/earth/colony/`. A run has it by a tool's `withColony(rules)`, or in the game by
`?colony=reference` ([`colony.mode.md`](colony.mode.md), #4065), which puts `withCuriosity` on too.
With it alone on, the Invid still act exactly as they do without,
unless [`withCuriosity`](colony.curiosity.md) (#4059) is put on as well.

```
npx tsx tools/invid/swarm/colony.inject.ts --town 5 --scouts 5 --ticks 180
npx tsx tools/invid/swarm/colony.inject.ts --town 5 --scouts 5 --ticks 180 --script my-events.json
npx tsx tools/invid/swarm/colony.inject.ts --town 5 --scouts 5 --soldiers 1 --ticks 60 --script tools/invid/swarm/colony.blast.json --shake on
npx tsx tools/invid/swarm/colony.inject.ts --scene dust
npx vitest run src/core/earth/colony tools/invid/swarm/colony.inject tools/invid/swarm/colony.produce tools/invid/swarm/colony.scenes
```

The first prints one JSON line: the revision, the command, what happened, how much was
sensed and dropped, and a digest of the final run. The pilot fires three shots. `--soldiers 1` adds a
Soldier, `--shake on` the trial of a Scout's feet (below), and `by` in what it prints is how
often each kind was told of something, by the way it came. A
`--script` is a list of `Injected` (`colony.inject.ts`): a `Fact` without its `source`,
and the ledger tick it happens on. A `--scene` is one of the short scenes in
[`colony.scenes.ts`](colony.scenes.ts) (#4056): `dust`, `bail`, `mine`, `flock`, `loss`.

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

## Who senses what

`senses.ts` (#4058). `acuityOf` says what one of them has now, `mediumOf` what the place lets
through, and `project` puts a cue to both. They are the game's own senses: the numbers come
from `guide/skill`, `royal.ts`, `scout.ts` and the rest, not from copies here. The player is
an argument of none of them.

| Who | Eye up, m | Sight and flash: range, each side, all round inside | Protoculture | Hears | Feels the ground |
|---|---|---|---|---|---|
| Scout | 1.7 | 70 m, 60°, 3.5 m. Tending: 32° and no all-round. Peeking: its light's cone. Sharper with its `edge` | all kinds | nothing | no; in the trial, within 25 m and at 0.5 or more |
| Soldier | 2.05, less ducked | 95 m, 60°, 4 m | nothing | all, as far as it carries | no |
| Shock Trooper, up | 3.5 | 60 m, 65°, 5 m | all but a torn plant | nothing | no |
| ...climbing out | 3.5 less how deep | the same once its eye is out | nothing | nothing | no |
| ...digging in | | nothing at all | | | |
| ...under the ground | | none | nothing | nothing | as far as it carries |
| Enforcer | 7.5 | 100 m, 50°, 4 m | all but a torn plant | nothing | no |
| Royal, pink | 7.4 | 150 m, 75°, 9 m | engines, cells, plants, at twice the reach | guns, from 320 m | no |
| Royal, green | 7.4 | 80 m, 55°, 7 m | the same, at 0.35 of the reach | guns, from 60 m | no |

- **Nobody** senses anything when down, coming down out of the sky, or knocked off its feet
  (but for a Shock Trooper under the ground).
- **An Enforcer** makes nothing of what is within 4.5 m of it on plan, so the row's 4 m
  is never reached: it already ignores whoever is right under it.
- **Told to leave a cell alone**, a Scout, a Shock Trooper or an Enforcer feels nothing raw
  within 8 m of it. A Royal that has been fooled by one feels nothing raw at all.
- **Distance** is in all three dimensions, from the eye; for the ground, from the feet.
- **How strong**: the strength given, down in a straight line to nothing at its reach. A Royal
  hears a gun by its own distance and not the gun's. Under half a hundredth it is nothing.
- **How long**: a flash, a sound, a pulse and a shake are for the tick they happen. What stays
  to be seen is looked for again every tick, from where the Invid is by then.
- **What stops sight**: the walls, the dust, facing, range. It goes in at a window or an open
  door and through a house by two windows, as their sight of the player does. A Soldier in a
  house sees by its rooms. A Scout hunting with its searching eye to use looks in only by that.
- **What stops a sound or a pulse**: nothing but distance, as it is in the game. A wall takes
  the place away instead: heard and not seen, a thing has only a direction.
- **The ground** is shaken by what is on it. More than 1 m over it, and more than its own
  `radius`, a thing is in the air and shakes nothing. How high is by the ground under it.
- **Order**: the cheap tests first. A sight line is traced once for each cue at the most, and
  only for what is in range and in front.

A sense says nothing of priority. Orders, a Royal's holding of fire and the shelter of a
plant are what they were: nothing here writes to them.

**The Scout's feet** are the one new sense, and a trial: `withColony(rules, producers,
{ scoutShake: true })`, or `--shake on`. Off, a Scout has none. On, it must be standing on
the ground: not flying, not on a roof. The two numbers are guesses (`SCOUT_SHAKE`).

**What a sound or a pulse is `of`.** The filters need to tell a gun, a cell and a torn plant
from the rest, so a `Payload` can say so. Leave it out for an engine's pulse and for any
sound but a gun's. A producer that leaves it out for a gun makes one no Royal hears. The
Invid is never told it.

## The registry

`SOURCES` holds the slots. Add at the end only: a slot is part of an id.

| Slot | Source | Reported today | Whose |
|---|---|---|---|
| 0 | `weapon` | The player's guns and missiles going off | #4052, #4057 |
| 1 | `impact` | Their rounds on a wall or the ground; any window breaking | #4052, #4057 |
| 2 | `blast` | Missiles bursting, mines, cars, with the smoke of each | #4057, #4056 |
| 3 | `collapse` | A house coming down, with its smoke | #4057, #4056 |
| 4 | `trail` | `dust:<bike>:<tick>`, a Cyclone's dust. Smoke is reported here too, and is part of its blast | #4056 |
| 5 | `life` | `flock:<n>`, birds going up; `fell:<id>`, one of theirs going down | #4056 |
| 6 | `script` | whatever a tool says | `colony.inject.ts` |

### From source to event

Each row is a fact the step already told (`RunStep`), read once the step is done. A
strength is what it is on top of it; the distance is where it is nothing.

| What happens | Read from | Key | Flash | Sight | Sound | Pulse | Shake | Told already (`echo`) |
|---|---|---|---|---|---|---|---|---|
| Hand blaster fired | `blaster.shot`, `.ping` | `hand:muzzle` | 0.6, 60 m | | 0.6, 45 m | 0.6, 30 m | | pulse, sound |
| Saddle gun fired | `blaster.shot`, `.saddle` | `saddle:muzzle` | 0.6, 60 m | | 0.6, 45 m | | | sound |
| Armour gun fired | `armour.shot` | `armour:muzzle` | 0.8, 90 m | | 0.7, 90 m | | | sound |
| Armour missiles leaving, all of one step | `armour.launched` | `armour:launch` | 0.6, 70 m | | 0.6, 60 m | | | sound |
| A round of the first two on a wall or the ground | `shot.lands`, `.to`, `.travelMs` | `hand:strike`, `saddle:strike` | | 0.4, 35 m | 0.3, 20 m | | | |
| A round of the armour's there | the same | `armour:strike` | | 0.5, 45 m | 0.4, 30 m | | | |
| Windows going from whole to broken, by anything: one for each house a step | `glass.broke` | `pane:<id>`, the nearest to the hit | | 0.6, 50 m | 0.6, 40 m | | | |
| A missile bursting, on an Invid or not | `armour.bursts` | `burst:<tick>:<n>` | 1, 150 m | 0.5, 90 m | 1, 150 m | | 1, 150 m | sound, shake |
| A mine | `mines.blew` | `mine:<tick>:<n>` | the same | the same | the same | | the same | sound, shake |
| A car, driven or the street's | `carBlasts`, `street.blasts` | `car:<id>` | 1, 150 m | 0.6, 110 m | 1, 150 m | | 1, 150 m | shake |
| A house starting down | `ruins.events`, `fall` | `house:<building>` | | 0.8, 160 m | 1, 150 m | | 1, 150 m | |
| A Cyclone's dust (`trails.ts`) | | `dust:<bike>:<tick>` | | 0.25 to 0.7 by speed, 120 m | | | | |
| Birds going up, one of theirs going down (`life.ts`) | | `flock:<n>`, `fell:<id>` | | 0.5, 90 m; 0.8, 60 m | | | | |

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
- **A blast and its smoke are one.** `bangs.ts` says the flash, bang and shake, `aftermath.ts`
  what stays to be seen, both under the key `blastsIn` gives it.
- **Chains.** A mine set off by a car or a mine goes off on a later tick, as one of its own.
- **Every gun, and a missile leaving, is `of: 'shot'`**, so that a Royal hears it as it does
  by the older path.
- **`echo` is of the thing and not of each kind of them.** A Royal has heard a launch already
  and a Soldier has not, but both have it marked: better one told too little than two alarms.
- **A blast spreads 3 m, and a falling house as far as it is tall or wide** (`radius`), so
  the ground shakes with them though they are seen a little way up.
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
| A round or a blade on an Invid's body | It knows by its own path, and the others see it go down (`fell`) |
| Things ridden or kicked over, the Cyclone hitting a wall | No ticket yet. A window it goes through is reported |
| A thrown cell cracking | The older pulse tells it (`pulsesOf`) |
| The Veritech's guns and missiles, the beacon, a Zentraedi's fire | None of it is in the Earth town |

**To add a source**, write a `Producer` in a file of its own and put it in `PRODUCERS`
(`src/core/earth/colony/index.ts`). It goes by the step's own facts and never by a camera,
a particle, a sound or a graphics setting. Give one physical thing one `key` whoever
reports it, so that a window the blaster and the glass both speak of is one occurrence.

## Dust, smoke, birds and losses

All of these are only there to be seen (#4056): a wall, the storm or a turned back hides
them, and a Scout that comes late sees what is left. They fade evenly to nothing over
their life, which counts from the last tick they were reported.

| What | Life | Bound | When it is another |
|---|---|---|---|
| Dust | 192 ticks, as long as a puff is drawn | 10 patches, 20 m or more apart; flat out leaves about 9 | 20 m on from any patch still there |
| Smoke of a mine or a missile | 92 ticks | one each | every blast |
| Smoke of a car that blew | 780 ticks | one a car | never |
| Smoke of a house that fell | 18,000 ticks, as long as its rubble smokes | one a house | never |
| A flock going up | 90 ticks | one a flock, and there are five | after 30 s of nothing sending it up |
| One of theirs going down | 120 ticks | one each | never |

- **Dust** (`trails.ts`) goes by `smoke/dustRaised.ts`, the rule the picture goes by too:
  how fast, sliding or not, on its wheels or its boots, on sand or bare earth. The town
  has no water and no rain, so dry ground is what is neither grass nor paving. A graphics
  setting changes how many puffs are drawn and nothing here.
- **A bike with nobody on it** raises it as long as it rolls, its engine running or not.
  Stopped, it leaves only what still hangs. Its engine is felt by the old path.
- **Smoke** (`aftermath.ts`) is a sight and no more. The flash, bang and shake of the same
  blast are `bangs.ts`' (#4057), and the two are one occurrence, placed where it went off.
- **A flock** (`life.ts`) sent up only by Invid coming near is not reported. They see each
  other move already, and this is to be told once. So their going about cannot keep the
  birds, and with them each other, going: one mine and a minute after it is a test. A
  blast or a house coming down is told whoever caused it, an Invid too: a car blows once
  and a house falls once, so that ends. The price is that a flock they are told of was
  never sent up just by one of them passing.
- **A loss** says that one fell there. Under the ground, nobody sees it.

Not reported: dust the Invid raise themselves, the puff at landing boots, a car burning
on its fuse, the wisp a wreck keeps for good, and the Invid's own missiles. An engine, an
open cell, a torn Flower and the others' movement keep their own paths, and are not told
of here a second time.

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

## In a game (#4065)

`run.colony` holds the exact causes, so no page is sent it, nor any Invid's `senses` or
`attention` (`core/net/view.ts`). A page gets how each looks instead: `Scout.shows`, by
`colony/shown.ts`. The dust of a Cyclone rolling with nobody on it, which the Invid see, is
drawn where the colony is on.
