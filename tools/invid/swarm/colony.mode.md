# The colony as one setting

The switch that puts all of it in a game (#4065; the design is [`colony-v2.md`](colony-v2.md),
sections 5, 8 and 9): Options > Experimental > **Invid colony**, or `?colony=reference`. It is
off, and Earth's Directed C plays as it did. The code is `src/core/earth/colonyOption.ts`.

**`reference` is set by hand.** It is [`colony.curiosity.md`](colony.curiosity.md)'s table,
`CURIOUS_REFERENCE`, on top of Directed's own. Nothing has been trained, and nothing here says it is
better.

## What comes first

| Order | Says | The Invid |
|---|---|---|
| 1 | A shared world | Directed, always: it is made of its seed alone, and no page's word reaches it |
| 2 | `?swarm=current`, `a`, `b` or `c` | That setting as it always was ([`playtest.md`](playtest.md)), and no colony, whatever else is said or picked in the menu |
| 3 | `?colony=reference`, or the menu | The colony |
| 4 | Anything else, or nothing | Directed |

A word none of these knows, a stale or broken stored pick, and a table that is not wholly right all
come to 4. A `swarm` word that is not one of the four is no word.

It is in the run's rules, so the server and the page have the same. A page is sent neither the ledger
nor what is on any Invid's mind: only how it looks ([`colony.md`](colony.md), "In a game").

## The arms, for the tools alone

`colony.arms.ts`. The first two are the game's own setting, by the game's own functions.

| Arm | What is different |
|---|---|
| `directed` | Earth as it ships |
| `reference` | `?colony=reference` |
| `senses` | They sense it all and do nothing about it |
| `social-muted` | Nothing they see of each other counts, in any choice |
| `orders-muted` | A leader's words reach nobody; it still calls and points |
| `both-muted` | Neither |
| `no-sight`, `no-flash`, `no-pulse`, `no-sound`, `no-shake` | Nothing new comes that way. What they felt or heard before the colony, they do still |

```
npx tsx tools/invid/swarm/colony.play.ts --case development-01/seen/n5 --arms directed,reference,social-muted
npx tsx tools/invid/swarm/colony.play.ts --case development-04/mixed/n5 --arms reference --seconds 300 --twice
npx tsx tools/invid/swarm/runner.ts --scenario ride --town 5 --rng 1 --scouts 5 --soldiers 1 --colony reference
npx tsx tools/invid/swarm/runner.ts --scenario ride --town 5 --rng 1 --scouts 5 --soldiers 1 --colony orders-muted --twice
npx vitest run src/core/earth/colonyOption src/core/net/invidColony src/render/invidPoses tools/invid/swarm/colony.arms
```

`colony.play.ts` has nobody in it ([`v2/colony.md`](v2/colony.md)): a case is that one's, or
`<town>/seen/n<Scouts>`, a quiet town with a blast in plain view of one Scout at 20, 80, 140 and 200 s
(`colony.seen.ts`). It prints a line an arm: things sensed, choices, how many the others made, a
digest of every tick, and any sign of a player (which fails it). `runner.ts` has a player.

## Watching it

`npx tsx tools/invid/swarm/colony.play.ts --links` (`--town N` for another) prints links to put after
the game's address. Those with `invidpose=` open the pose viewer
([`README`](../../../src/render/invidPoses/README.md)); it is given no run, so nothing there touches a game.

- **To play:** `?biome=earth&intro=0&cityseed=5&colony=reference`, and the same without its last word.
- **Five minutes with nobody there:**
  `?biome=earth&intro=0&cityseed=5&scout=off&invidpose=replay:observe:seen:5&poseview=street&colony=reference`.
  The eye goes to whichever Scout the next blast is in sight of; a last `:3` keeps it on the third.
  `quiet`, `mixed` and the rest of the scripts work too. Without `colony=reference` it is Directed.
- **Real cases with a player:** `invidpose=replay:swarm:soldier:5&colony=reference`, and `gap`, `escape`, `lure`.

Nothing on the screen says where a thing happened: no post, no mark. Only the Invid do.

## Blind pairs

`invidpose=replay:blind:<script>:x` and `...:y` are one town, one start and one script, one side
Directed and the other the colony. Which is which goes by the town and the script; neither the
picture, the label nor the link says it.

| Script | What happens | Long |
|---|---|---|
| `blast` | A second in, a mine goes off in plain view of one Scout; the eye is on that one | 25 s |
| `fall` | One of theirs is brought down before two that look that way and one that does not | 8 s |
| `order` | A Soldier calls the Scouts and sends them down the street, and falls | 8 s |
| `cell` | A cell cracks. They have always gone to one, so this is a control: say so if you can tell the sides apart | 25 s |
| `seen` | Five minutes with nobody there; a mine goes off in plain view of one Scout at 20, 80, 140 and 200 s (#4070) | 5 min |
| `mixed` | Five minutes with nobody there; random-spot blast, cell and torn plant (mostly occluded blasts; #4070) | 5 min |
| `quiet` | Five minutes with nobody there and nothing happening: quiet control (#4070) | 5 min |

Short playable comparison links (`?shotcolony=<glass|impact|blast|trail|soldier|decoy>:5`, printed by
`npx tsx tools/invid/swarm/colony.play.ts --play-links`) and the full v2 handoff index live in
[`README.v2.md`](README.v2.md).

1. Open `x`, then `y`, each from its start. Watch without sound.
2. For each write down: what drew their attention, whether it spread, whether it faded, and which
   side was more like living things, or neither.
3. Only then `npx tsx tools/invid/swarm/colony.play.ts --key`, with the same `--town`.

Do two towns or more: the sides change places from one to the next.

## What it does today

2026-12-31, development towns, 5 Scouts, nobody there, five minutes. Not a score.

- **Out of 8 towns' `mixed` scripts, 2 had a Scout sense anything new** (with 16 Scouts, none of 2).
  A blast at a random spot has walls round it, and its smoke is gone in 1.5 s. A cell and a torn plant
  are older senses' and come out as Directed. So most of a quiet game looks as it did.
- **A blast in plain view (`seen`, 8 towns): the Scout it is in view of starts and looks, and goes back to its
  rounds.** One look a blast and nobody goes to see, for by then there is nothing left to see.
- **It seldom spreads.** Since #4297 a Scout can take notice of one that has noticed something. In these 8 towns that
  changed 1 (`development-03`); in the other 7 `social-muted` goes the same way to the last tick.
- **Time**: with 16 of them it adds well under 1 ms to a step's p95 on a desktop, but not in a made-up
  flood. [`colony.bench.md`](colony.bench.md) has it part by part. No physical phone was measured.
