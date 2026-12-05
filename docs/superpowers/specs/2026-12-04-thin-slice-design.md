# Design — The thin slice

**Date:** 2026-12-04 · **Status:** draft, awaiting David's approval
**Source material:** `docs/seed-braindump.md` (his verbatim words)

## Intent

Launch a Veritech off the SDF-1 and chase an intruder into a breach in its
hull. No weapons, no damage, no transformation. Roughly two minutes, start to
finish, in a browser.

The slice exists to answer one question that cannot be answered any other way:
**does flying a Veritech past the SDF-1 produce awe?** Everything in it serves
that. A feature that does not help answer it is out, however cheap.

It is also the tracer bullet — the thinnest path that touches every layer, so
that the architecture is proven by something real rather than designed in the
abstract.

## Goals

1. **It feels good to fly.** Responsive, not sluggish. David's must-have, in
   his words, stated twice.
2. **It produces awe.** The SDF-1 reads as enormous; the Veritech reads as the
   cartoon's. The harder goal, and the real one.
3. **The feel question is cheap to re-ask.** Tuning happens in the air, with
   sliders, not in a JSON file between builds.
4. **Every layer is exercised** — load, render, input, simulate, sequence,
   deploy.

## Non-goals

Weapons, missiles, damage, enemy AI, transformation to Guardian or Battloid,
inventory, menus, save state, score, multiple missions, planets, cities,
destructible anything. All recorded in `CutList.md` with a revisit status.

## Anti-goals

Three ways this fails while technically working.

1. **It looks like a tech demo.** Grey geometry, correct physics, no feeling.
   Then it answers the control question and nothing about awe, which is the
   half David cares about.
2. **It flies like a spreadsheet.** Numerically defensible handling that is
   unpleasant in the hand. `CONSTITUTION.md` §6: the felt verdict wins.
3. **It calcifies.** Choices made for the slice — arcade flight, no touch
   input, DOM HUD — harden into things nobody can change. Each is explicitly
   built to be replaced.

## Constraints

- **Browser, cold cache, unknown device.** `CONSTITUTION.md` §4. No install, no
  account. Current bundle is 262 KB gzipped before any models.
- **60 fps is the feel floor.** Below it, no amount of tuning reads as
  responsive.
- **`src/core` stays engine-free** (`Decisions/0002`). The flight model is core.
- **Assets are CC-BY** (`Decisions/0004`) and every author must be credited.
- **Audio is unsourced.** David wants original Macross/Robotech sound. None is
  in the repo. The slice must run and be judged without it.

## Approaches considered

### Flight model

| Option | Trade-off | |
|---|---|---|
| **Arcade** | Velocity follows the nose, strong damping. Immediately intuitive, maximally responsive. "No up or down" becomes cosmetic. | **chosen** |
| Arcade with weight | Momentum you can feel; risks reading as the sluggishness David named as the failure. | |
| Newtonian | Genuinely spacey, genuinely hard, fights the player. | |

David chose arcade **with the explicit requirement that it be swappable**. That
converts a preference into an interface: `FlightModel` is a named type in
`src/core` with one implementation today and room for others. The three options
above differ mostly in constants, so the interface costs almost nothing now and
buys the whole question later.

### HUD technology

| Option | Trade-off | |
|---|---|---|
| **DOM overlay (HTML/CSS above the canvas)** | Fastest thing in existence to restyle, which is what "easy to adapt and modify" asks for. Costs a compositing layer. | **chosen** |
| Babylon GUI | Renders in-engine, scales with the canvas. Far more friction to iterate on, and its layout model is nobody's favourite. | |

David said explicitly he wants the UI easy to adapt. DOM wins that outright.

### Intruder behaviour

| Option | Trade-off | |
|---|---|---|
| **Scripted path with a lead-in** | Deterministic, tunable, impossible to lose. No AI to build with no combat to use it. | **chosen** |
| Pursuit AI | Unnecessary now, and its quality would be invisible in a two-minute chase. | |

## The slice, beat by beat

| # | Beat | Why it is in |
|---|---|---|
| 1 | **Load.** Dark, a logo, a progress indicator. Then straight in. | The click-to-play bar. No menu. |
| 2 | **On the deck.** Third person, Veritech on the SDF-1's arm. Battle visible at distance — tracer fire, distant hulls. Brief, cinematic, no input. | Establishes scale before the player can look away from it. Awe is cheapest here. |
| 3 | **Launch.** Catapult throws you clear. Control hands over the instant you are off the deck. | The handover moment is the first thing the hands feel. |
| 4 | **Free flight.** The SDF-1 is right there, enormous. Nothing is asked of the player for a few seconds. | This is the slice's actual subject. Do not rush it. |
| 5 | **Contact.** Radar tone, HUD marker, the Queadluun-Rau crosses your view. | Objective becomes obvious without text. |
| 6 | **Chase.** It runs for the breach along a path that keeps it visible and keeps the hull in frame. | Flight under intent rather than flight for its own sake. |
| 7 | **Entry.** It enters the breach. You follow across a trigger plane. Doors are a sound and a flash, not geometry. Cut to black. | A clean end that implies a beginning. |

**Duration:** roughly 90 seconds to 3 minutes, mostly determined by how long
beat 4 is allowed to breathe.

**Failure:** none. Losing the intruder means it waits. Hitting the SDF-1 is a
graze — a camera shake and a scrape, no damage, no reset. Nothing in the slice
punishes the player, because every interruption costs a reading of the feel.

## Architecture

```
src/core/          engine-free, runs in node, unit tested
  loop.ts          fixed-timestep accumulator (exists)
  flight/          FlightModel interface + ArcadeFlightModel
  input/           InputIntent — device-independent axes
  mission/         the beat sequencer as a state machine
  camera/          chase-camera spring math

src/render/        Babylon.js
  scene.ts         scene assembly (exists, placeholder)
  shading/         cel-shading pipeline and outlines
  models/          glTF loading, scale normalisation
  devices/         keyboard+mouse and gamepad -> InputIntent

src/ui/            DOM overlay
  hud/             HTML/CSS, no framework yet
  tuning/          dev-only slider panel
```

**`FlightModel`** is a pure function of state: `step(state, intent, dtMs) ->
state`. No Babylon types cross into it. Swapping arcade for anything else means
adding a file, not editing the renderer.

**`InputIntent`** is the abstraction the board's `Lock UI/menu design language
and input abstraction early` card is about. Devices produce normalised axes —
pitch, yaw, roll, throttle, boost — and nothing downstream knows what produced
them. Adding touch later is a new device adapter, not a retrofit. This is the
cheapest it will ever be.

**The tuning panel** exposes the flight constants, the camera spring, and the
cel-shading parameters as live sliders, openable while flying. This is the
single highest-value item in the slice for the goal that matters, and it is
roughly half a day. It is dev-only and excluded from production builds.

## The look

Cel shading is where the cartoon is won or lost.

- **Flat colour ramps, not PBR.** `@babylonjs/materials` provides `CellMaterial`;
  a custom `NodeMaterial` is the fallback if its ramp control is too coarse.
- **Ink outlines** via Babylon's `renderOutline` / inverted-hull, width tuned
  per model rather than globally — a 15 m mecha and a 1 km ship need different
  line weights or the ship looks like a sticker.
- **Bright, saturated key colours** with a hard terminator. 1980s cel, not
  modern toon-PBR hybrids.
- **Most source models ship with zero or one texture, which helps.** The look
  wants flat regions, so untextured meshes with assigned material colours are
  closer to target than photoreal maps would be.

**Scale is the instrument of awe**, more than shading is. The SDF-1's canonical
length needs confirming during the `Canon.md` work and then honouring — the
feeling depends on the Veritech being correctly tiny against it.

## Performance budget

| Item | Budget |
|---|---|
| Frame rate | 60 fps on a mid-range laptop; degrade gracefully, never stutter |
| Initial download | Under 10 MB total, models included |
| Time to interactive | Under 5 seconds on a cold cache |
| Triangles on screen | Under 150k |

The Queadluun-Rau is 473k triangles as downloaded and must be decimated to
roughly 40k before it enters the repo.

## Left to the builder

- Exact flight constants. They are starting values to be dialled in by feel.
- Camera spring tuning, within "lag sells speed".
- The intruder's spline, subject to keeping both it and the hull in frame.
- HUD contents beyond a radar/target marker and a throttle readout.
- Whether beat 2 is a fixed camera move or a playable idle on the deck.

## Appetite

**Roughly four to six weeks, measured in David's review rounds rather than in
calendar time.** Agent time runs in parallel and is not the constraint; his
attention is. A round is one thing put in front of him to look at.

Two checkpoints:

1. **Flying within days.** Flight model, tuning panel, placeholder geometry,
   deployed to a preview URL. The handling verdict lands while it is still
   cheap to act on. Everything after this is dressing on a core known to feel
   right.
2. **The full slice**, look earned rather than faked: processed assets, a real
   cel-shading pass, the seven beats staged, placeholder audio in.

Any extension past that is a decision he makes holding a controller, not one
that happens by drift.

## Settled after the builder check

A reviewer read this as the builder who would implement it. These are the calls
made in response, each mine unless marked. The questions only David can answer
are tracked separately in `Needs David`.

**Build order is play-first, not beats-first.** The flight model, the tuning
panel and a deployable preview come before any staging. David gets a build to
fly against placeholder boxes early, and the handling verdict lands while it is
still cheap to act on. The seven beats are then dressing on a core already
known to feel right. Front-loading the beats and hoping at the end is the shape
that failed on the previous project.

**Beat 2's battle is a VFX fake.** Billboarded silhouettes, particle tracers,
distant flashes. The asset set has exactly one capital ship and it is the one
you are standing on. The backdrop is not built to be flown toward.

**Beat 1 gets a diegetic launch input.** Browsers block audio until a user
gesture, so a silent cold start is not a free choice. One press that reads as
"launch" rather than as a menu satisfies both the browser and the no-menu bar.
Cheap now, ugly retrofitted.

**The slice lives on a Vercel preview URL until judged**, not on
`robotech.baldie.ai`. Pushing to `main` is publishing (`Decisions/0003`).

**Also settled by the builder, as its own calls:** reverse or logarithmic depth
for the ~1:50,000 near/far range; render interpolation between 60 Hz sim steps
for high-refresh displays; collision against proxy volumes rather than the hull
mesh; a decimation toolchain for the 473k Queadluun-Rau; an instant-replay
affordance after beat 7, since a feel verdict means flying it a dozen times;
and a graceful desktop-only notice for anyone opening it on a phone while touch
is cut.

**Beat 7 is a portal, not an interior** (David, 2026-12-04). The breach is a
dark plane on the hull with a trigger volume; the doors closing are a sound and
a flash; the cut to black happens before anything inside is seen. The shallow
interior is deferred to `CutList.md`. This takes the only modelling task off
the critical path, at the cost of ending the slice on a fade rather than an
arrival. Revisit if the ending reads as abrupt when played.

**Still outstanding: the deck.** Beats 2 and 3 launch from the Prometheus on
the SDF-1's arm. The model is confirmed to be in attack configuration, so the
arm exists, but a 10k-triangle hull almost certainly has no flight deck or
catapult. Either a small deck prop is modelled, or the shot is staged tight
enough that a generic platform reads as one. The second is cheap and probably
enough, since the camera is behind the Veritech and moving.

**Originally surfaced as a larger workstream:** the deck and the breach are
geometry nobody has. The Veritech launches from the *Prometheus*, the carrier grafted to the
SDF-1's arm, which canonically exists only in the attack configuration — and
nothing says which configuration the downloaded model is in. Beat 7 needs a
hole cut into the hull and doors that close. Neither is in the asset set,
neither is mechanical, and both sit on the critical path of the slice's first
and last beats. Scope depends on how real beat 7 has to be, which is David's
call.

## Open dependencies

1. **Models.** David downloads the three from `Decisions/0004`
   (`Needs David`). Until then, development proceeds against placeholder
   geometry at correct scale.
2. **Audio.** Unsourced. The slice ships silent if necessary and is judged
   anyway — but an atmospheric brief judged in silence is being judged with one
   hand tied, so sourcing is worth raising before the verdict.
