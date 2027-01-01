# What the Invid do about what they notice

Attention, and one new choice for a Scout (#4059; the design is [`colony-v2.md`](colony-v2.md),
sections 3, 4 and 9), on top of the evidence of [`colony.md`](colony.md). Tools put it on with
`withCuriosity(withColony(rules), { table?, tells? })`, a game with `?colony=reference` ([`colony.mode.md`](colony.mode.md)). Earth's Directed C plays as it did.

```
npx tsx tools/invid/swarm/colony.curious.ts --scene smoke
npx tsx tools/invid/swarm/colony.curious.ts --scene repeat --town 11
npx tsx tools/invid/swarm/colony.curious.ts --scene smoke --weights '{"glance":0,"habit":1,"probe":0}'
npx vitest run src/core/earth/colony tools/invid/swarm/colony.curious
```

Scenes: `smoke`, `repeat`, `two`, `danger`, `order`, `pair`, `noise`. Each has nobody in
it but the Invid (`v2/unobserved.ts`). The command prints what each Invid came to: choices,
what it could have done, what it chose, how long its body did it, what held it, how it
ended, and a digest. `--mute on` takes away all they see of each other.

| File, in `src/core/earth/colony/` | What it holds |
|---|---|
| `attention.ts` | One Invid's focus, and what it has got used to |
| `curiosity.ts` | What a Scout could do about it, the six weights, and seeing it through |
| `attend.ts` | Both in a run: what comes first, the other castes, the trace |
| `expression.ts` | What its bearing should say, for the poses and sounds to come |
| `company.ts` | What a Scout makes of another that has plainly noticed something (#4297) |
| `cues.ts` | When that changes, for the ear ([`colony.sounds.md`](colony.sounds.md), #4064) |

## One tick

1. At the end of tick `t` each Invid is told what it sensed (`Scout.senses`).
2. At the start of its step of `t+1`, `notice` puts that to its `Scout.attention`, by its own
   record alone. All of them go by the world as the step began.
3. If nothing else has a claim on it and it has something new on its mind, it chooses.
4. `stepScout` gets a `Heed`: a spot to look at, and perhaps one to go to. It uses that only
   where it would otherwise be on its rounds. Ways, ground, flight and turning are its own.

## What comes first

In this order, and any of them stops what it was doing: down, falling from the sky, knocked
over, an alert or a player it is still making out, an order, a falling house, its claw. A
flight is finished first. For the others, a Soldier pointing, firing or searching a house, and
a Shock Trooper that is not up, are busy.

- **Nothing here is a lead.** `alert`, `told`, `claw` and aim are never written. If it turns
  to look and sees the player, its own eyes have found them, by the old path.
- **An alert ends it.** The focus goes and that place is no longer thought harmless.
- **An order only holds it.** The focus can stay. If the leader falls and the thing is still
  there once the pause is over, it goes to look.

## The focus

| Rule | Value (`ATTENTION`) |
|---|---|
| Forgotten with no more of it for | 120 ticks |
| Kept at least, unless something is at 0.7 or over | 12 ticks |
| Another takes over only by | 0.15 more |
| Two rough spots are one place within | 12 m, or 1.5 sixteenths of a turn |
| The same again within this is still one episode | 60 ticks |
| Things it is used to at once | 4 |
| One time less used to it after quiet of | 600 ticks |

- **How much it matters** is its strength times how new it is: 1 at first, a third less for
  each harmless episode there, back with quiet. Much stronger than before (0.3), or elsewhere,
  or of another kind, it is new.
- **Each episode is dealt with once.** Smoke that hangs for five minutes gets one visit.
- **Forgotten means stopped.** One on its way to something it has seen no more of for 120
  ticks gives up where it is. So a flash draws a look and a few steps, and smoke a visit.
- **The one before** is kept until it would have been forgotten, for a look from one to the other.

## No event counts twice

- An occurrence marked `echo` is never a focus, and neither is what stays of it to be seen.
- One **without** the mark is treated the same if the older path has the Invid alerted by then.
  So an armour missile's launch that rouses a Royal is one event to it, marked or not (#4157).
- Heard that way and then seen there, with the same beginning, is one thing.
- What one Invid does is no event: it is never put in the ledger. Another Scout can see it move
  (`neighbors.ts`), and weighs that in a choice of its own (`company`); and it can see that it has
  noticed something, as below.

## One that sees another at it (#4297)

`company.ts` gives a Scout one more thing to have on its mind, of a family of its own, `shown`. It sees the others
as it always has: the nearest four within 30 m, before its eyes, nothing between. Of each it
gets what `expressionOf` says, which is what the body on the screen is posed from.

| It has | It never has |
|---|---|
| That the other is up and looking, for 12 ticks at least | What the thing is, or that it is real |
| Which way its eye points: the thing is taken to be 8 m along that | Where it is or how far off |
| How sure it is, times 0.69 | Anything of one alerted, ordered, flying or clawing: nothing of the player |

- **It dies out.** Each time it is fainter, never strong enough to startle, and under anybody's notice within eight.
- **One that looks right at it is no news**, so two never set each other off.
- **Its own senses come first.** Where it senses the thing itself it goes by that, and a place it has seen to itself is
  not news because another looks there.
- What it does about it is weighed by the same six weights. `mind: 'A'` (`social-muted`) takes it away.

This goes past `colony-v2.md`, which let a neighbor's pose stand for no event and had only its movement seen. It is no event still,
but the pose is now something to see: #4067 measured that by movement alone nobody ever takes notice.

## A Scout's choice

| It could | When | Where |
|---|---|---|
| carry on | always | |
| glance | once for each thing | from where it stands, 75 ticks |
| inspect | it perceived a place, within 60 m, on the ground, with a way there | 4 m short of it, 90 ticks |
| withdraw | the same, within 25 m | 14 m further off |

A direction alone gives it nowhere to go, so it can only look that way. It chooses again after
a look, a way that failed or an interruption: three times at the most for one thing. No
nearer for 90 ticks, it gives up.

| Weight | Range | Reference | For or against | Its cue |
|---|---|---|---|---|
| `glance` | 0 to 1 | 0.9 | a look | strength by newness |
| `probe` | 0 to 1 | 1 | going to see | the same; half when nothing of it is left to see |
| `stretch` | 0 to 1 | 0.3 | against going to see | how far, over 60 m |
| `alarm` | 0 to 2 | 1.5 | drawing off | strength by newness, by how close |
| `habit` | 0 to 1 | 0.35 | carrying on | 1 tending a plant, else 0.5 |
| `company` | 0 to 2 | 0.3 | a way others go, against one they stand in | `instincts.ts` alignment and crowd |

One table for every Scout. All the numbers are guesses to be tuned on development scenes.

## The other castes

Nothing of theirs is tunable. Each looks up once from what is 0.25 or more to it. A Soldier
and a Shock Trooper that is up turn to it if their own step left them standing. An Enforcer
and a Royal do not turn: for them only the expression says anything, and their eyes and heads
show it ([`colony.signals.md`](colony.signals.md), #4060). A Royal has one in the air too.

## For whoever draws or sounds it (#4060, #4061, #4064)

`expressionOf(invid, tick)` gives a mood (`quiet`, `uncertain`, `inspecting`, `startled`,
`wary`, `torn`, `lost`), the bearing it perceives, the one before for `torn`, how long, and
how sure. It is null when a pose of the game's has the body. It changes nothing.

## The trace (#4062)

With `tells`, `RunStep.curious` has one record for each Invid a step: focus, what held it,
its options with their cues and worth, what it chose, whether it would have chosen that
without the others (`direct` or `social`), whether its body did it, how it ended, and how it
moved. `tallyOf` adds them up. The trace never goes back into a choice.
[`colony.trace.md`](colony.trace.md) puts it beside what happened and what was sensed.

## Known gaps

- A Soldier that hears something does not go and search there: it only turns.
- A walking Soldier or Shock Trooper does not stop to look.
- In a game it is off but by `?colony=reference` ([`colony.mode.md`](colony.mode.md), #4065).
