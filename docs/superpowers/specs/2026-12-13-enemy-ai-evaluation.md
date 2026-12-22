# Enemy AI evaluation: why the foes read as dumb, and what to build

Date: 2026-12-13. Issue [#1150](https://github.com/baldie/Robotech/issues/1150). Written by a Tower cloud builder on Claude Fable 5.2, as David asked ("have fable evaluate our enemy AI programming. I want them to feel less 'dumb'").

Read from the code at `9eb76c8` (main), not from play: I cannot feel the game, so the ranking is my guess at what a player feels, from what the code makes a foe do. David's play outranks it (constitution §6).

## 0. The short version

The city foes have good **senses** and good **intentions**, and almost no **footwork**.

- Senses: eyes with a cone, range and line of sight through windows; ears; three alert states; a hunch about which building you went into (`guide/alert.ts`, `guide/tactics.ts`).
- Intentions: a utility brain picks wander, havoc, wary or hunt at 10 Hz with commitment (`ai/brain.ts`, `ai/behaviour.ts`); officers ambush and call grunts over, the boss sieges and leads sweeps (`guide/tactics.ts`); each unit type has its own skill levers (`guide/skill.ts`).
- Footwork: one rule. Every foe moves **from one street intersection to the next, along the centre line, facing the way it goes** (`guide/roam.ts` `stepRoam`). In a fight it either walks at you or **stops dead and shoots**. To get away it **turns its back and walks off**.

So what the player sees in a fight is a turret on legs, and what they see when it retreats is a target walking away. Those two are most of "dumb". The fixes are small, because the brain already knows when it is fighting, hurt or looking for you: it only needs more than one way to move.

**Why the kinds already feel different** (David: "the different AIs definitely feel different from each other"), and what must not be lost: the bodies (Regult legs and hops, Glaug boosters and hover, the boss flying), the skill table (the grunt reacts slower, aims worse, sees less, forgets sooner), and the tactics (only officers ambush and call, only the boss sieges). Every item below says how it keeps them apart: **each new behaviour gets a row per unit type, never one shared number.**

## 1. How it works today

One mind for every city foe, since #898: `guide/roam.ts`.

| Layer | File | What it does |
|---|---|---|
| Decide | `ai/brain.ts`, `ai/tree.ts`, `ai/utility.ts`, `ai/behaviour.ts` (`CITY_BEHAVIOUR`) | Scores four actions from a sensed `Situation`; holds a pick 1.4 s unless another is 0.15 better |
| Sense | `guide/alert.ts` | A look every 100 ms (cone 65°, 240 m to a pilot, 650 m to the machine), ears on the player's own noises, unaware → heard → spotted |
| Skill | `guide/skill.ts` | Grunt (Regult) worse on every lever; officer (Glaug) and boss the full kit |
| Tactics | `guide/tactics.ts` | Officer: ambush at your door, callout. Boss: siege, smash cars, sweep with escorts on parallel streets |
| Move | `guide/roam.ts` `stepRoam`, `choose`, `ranker` | Next intersection picked greedily (nearest to the goal as the crow flies), never straight back; speed by action; faces its quarry on a hunt, else its heading |
| Body | `foes/pods.ts`, `mind/boosters.ts`, `foes/podGait.ts`, `foes/lookAround.ts`, `foes/unstick.ts` | Legs, hops, the Glaug's hover, the hip gaze, the stuck watchdog |
| Space | `mission/tactics.ts`, `INTRUDER_BEHAVIOUR` | The space intruder's five actions. Not in scope: David's note is about the city |

The learned mind (#627, `mind/`) is off since #898; the rules mind is what ships. Everything below is hand-built on the rules mind, where #627's rule allows it ("hand code a particular behavior so we have a mix"): these are body skills (how to step), not decisions about what to want.

## 2. What reads as dumb, ranked by how much a player feels it

### 1. It stands still to shoot, and stands still to be shot (strafe)

`stepRoam`: on a hunt, `speed = 0` once inside `stalk` (110 m from a pilot, 170 m from a Veritech). It then fires bursts from that one spot until you leave or it dies. Under your guns it does not move a metre. This is every fight, so it is felt most.

**Build: side-steps.** While it holds on a hunt it shifts across its street between bursts, facing you the whole time: a point `lateral` metres off the centre line, the other side next time. More often when you are shooting at it or your nose is on it.

**Kinds:** the Regult shuffles, seldom, a short way, and often stays put (it is a grunt). The Glaug side-steps briskly and widely, every gap between bursts. The boss does not shuffle: it glides side to side the whole time it fires, the one foe that is never still.

### 2. It cannot back up (backpedal)

Walk a Battloid straight at a pod that is holding at 110 m and it stays planted until you are under its hull. And when it does break off (`wary`), it turns round and shows you its back for the whole retreat, guns silent.

**Build: backpedal.** While holding on a hunt, a quarry that comes inside a share of its stand-off makes it step back down its street, away from you, **still facing you and still firing**, slower than it walks forward. Its legs run in reverse (the gait's phase comes from metres walked, so walking it backwards is a sign).

**Kinds:** the Regult backs up late and slowly, so you can run it down. The Glaug keeps its distance well. The boss never gives ground: it is the relentless one (#910), and stays so.

### 3. Hurt, it fights on as if nothing happened, then routs with its back turned (fall back on low shields)

The foes have shields that refill when left alone 3 s (#796). Nothing in the mind reads them. `wary` triggers only under 25 % of total health, only against a spotted Veritech, and then it marches off down the street holding fire.

**Build: fall back.** Shield gone, it withdraws: backpedalling and firing until it has broken your line of sight round a corner, waits there while its shield refills, then comes back. A hurt foe that returns with its shield up reads as thinking; it also makes #796's regen something the player sees a foe use.

**Kinds:** the Regult panics: it turns and runs (today's `wary`, and it may not come back for a while). The Glaug makes the fighting withdrawal and returns. The boss does not flee; at most it climbs out of reach to recharge.

### 4. It finds its way by compass, not by streets (path to the noise)

`ranker` scores the next intersection by straight-line distance to where it heard you, and `choose` never turns straight back. Round a superblock (closed street runs, #664) the nearest intersection as the crow flies can be a dead end, so it circles the block or walks past the turn. From the street this looks like a foe that heard you and wandered off somewhere else.

**Build: street routes.** A breadth-first distance over the street graph from the goal's intersection, cached per goal, replacing the crow-flies rank for every "go there" (a sound, where it lost you, a hunt, a plan's post, a sweep lane). It is the same graph, so the cost is a table lookup.

**Kinds:** unchanged levers: the grunt still plods on to the next intersection before turning (`tactics` 0.35), hears 70 % as far and gives up in 6.5 s.

### 5. It only hears you (world noise)

`Quarry.noise` carries the player's own sounds. A building coming down, a car alarm, another pod's guns, an explosion you did not cause: silent to them. #627 asked for "every sound in the world, not only the player's".

**Build:** more sources into the same `Noise` list (collapses, alarms, foes' bursts and deaths), each with an earshot, and a foe's own noise never drawing itself. Then foes converge on a firefight, and a decoy becomes a tool (set a car alarm off, walk the other way).

**Kinds:** the grunt's ear is already shorter. Officers could tell a friend's guns from yours (and call it out); grunts come to look at anything.

### 6. It never uses height

Walkers keep the street. The boss flies at a fixed height per action (44 to 72 m). Nobody takes a roof or an overpass for a shot, though `sees` and `inLine` already tell it when a deck or a building is in the way.

**Build:** for flyers, a perch: when its line of fire is blocked (`inLine` false) and you are spotted, it climbs until the line is clear (bounded by `ROAM.clear`), then comes back down. For the Glaug, a booster hop onto a low roof or a highway deck beside its street when it has fuel and the roof gives a line. The Regult stays on the street: it has no boosters, and a foe that cannot follow you up is part of why it is the grunt.

**Kinds:** it is the body that decides: boss flies up, Glaug hops up, Regult cannot.

### 7. It does not use the city as cover

`Situation.cover` is 0 in the city. Only the officer's ambush post looks for a wall or a car. In a fight no foe steps behind a corner between bursts, and none comes at you from the side street.

**Build (after 1 to 3, on their parts):** peek: a holding foe near an intersection fires from the corner and steps back behind it between bursts (the side-step's target becomes the corner). Flank: with two or more foes on you, the second takes the parallel street (`sweepLanes` already lays those out for the boss).

**Kinds:** corners and flanks are officer skills (`tactics` 1); grunts come straight down the street, which is what makes a Glaug with two Regults a different fight from three Regults.

### 8. Smaller things

- **Group spacing.** Foes push each other apart by contact only. Two pods hunting down one street walk in a column and block each other's fire (their rounds stop on each other's bodies since #971). A lane offset per foe (its salt) would fix it cheaply; the side-step in item 1 covers part of it.
- **The telegraph every time.** A pilot hunt restarts its 1.6 s (grunt 2.4 s) stand-and-stare whenever the action changes back to hunt. After the first, a foe that has just had you should fire sooner.
- **Search is one point.** Lost you, it walks to where it had you and stands. It could check the nearest doors and the next corner.

## 3. Build order

Small PRs, each standard with its own `?x=off` kill switch (a `sim` switch: it changes the rules), each reporting `npm run ai:bench`, each logging its numbers in `Taste.md` as pacing guesses.

| Order | PR | Items | Kill switch |
|---|---|---|---|
| 1 | Footwork: backpedal and side-step on a hunt | 1, 2 | `?footwork=off` |
| 2 | Fall back on low shields | 3 | `?fallback=off` |
| 3 | Street routes to a sound | 4 | `?foepath=off` |
| 4 | World noise | 5 | `?worldnoise=off` |
| 5 | High ground | 6 | `?highground=off` |
| 6 | Corners and flanks | 7 | `?corners=off` |
| 7 | Smaller things | 8 | with their parent |

All of it follows #813: state on the foe's own record (`Roam`), stepped on the fixed tick inside `stepRoam`, the quarry an argument, the foe's seeded generator, no clock. None of it needs `core/loop.ts`, `core/run.ts`'s step order or `main.ts`'s step loop changed beyond reading a switch into the roam rules (and, for world noise, adding sources where `run.noise` is already made).

## 4. What I would not build

- **A general navmesh.** The street graph plus the contact step is enough for bodies 17 m tall; the foes do not go indoors.
- **A second brain.** Everything above is a way of moving or one more sensed fact for the brain that exists. Two deciders is how flip-flopping comes back.
- **Balancing by simulation.** These change how a fight feels. The numbers are guesses to be played, not targets to be fitted (constitution §6).
