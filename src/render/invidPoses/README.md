# The Invid pose viewer

A developer's tool (#4054; the design is colony spec v2, section 5). It stands Invid in the
Earth town in any pose the game can already give them, drawn by the views the game draws
them with, so easing in and out is what a player sees. It adds no pose and changes none.

It opens only from a link. Without `?invidpose=` the page fetches none of it but the few
lines that read the word (`poseLink.ts`). It is given a scene, a place and a seed, never the
run or its rules, so it cannot change what is played.

## Links

Put after the game's address. `scout=off` keeps the game's own Invid away.

`?biome=earth&cityseed=5&intro=0&scout=off&invidpose=scout:notice`

| Word | What it does |
|---|---|
| `invidpose=<what>[,<what>]` | A pose, or two side by side, the first on the left. `<caste>:<pose>` or `replay:<stage>:<args>` |
| `posecount=16` | That many of each, in rows of four, each beginning 130 ms after the last |
| `poseat=1200` | Held at that moment (ms), on a whole 60 Hz tick |
| `posespeed=0.25` | Slow motion, 0.05 to 2 |
| `poseview=close\|front\|side\|street` | From near by, or 36 m down the street. `shotcam=` overrides it |
| `posewalk=go\|spot` | Covers ground, or walks where it stands (a pair's default) |

The panel does the same by hand, with play, scrubbing and single ticks. Its "link" is always
the link to what is on the screen. The blue post is whoever they are after.

| Caste | Poses |
|---|---|
| `scout` | `patrol notice tend search chase windup flinch limp down land`, and with something on its mind (#4061): `idle curious blocked curiousroof curiouslimp startle wary torn lost curiousclaw` |
| `soldier` | `patrol point windup flinch duck down` |
| `trooper` | `patrol chase rise windup flinch land down` |
| `enforcer` | `patrol look turn windup chin flinch down` |
| `royal`, `royalgreen`, `royalblack` | `patrol watch point windup pods guard land flinch down` |

**An order, and a thing noticed** (#4060), which the game draws only where the colony keeps a
mind (`?colony=reference`, #4065). The Scout's are #4061's.

| Caste | Poses |
|---|---|
| `soldier`, `royal`, `royalgreen`, `royalblack` | `orders`: calls, then points at the place |
| `soldier`, `trooper`, `enforcer` | `heed`: called from its left, sent to its right. `lost`: its leader falls |
| all but `scout` | `wonder`: something it cannot make out. `start`: something strong, all at once |

Only the Scout has poses of its own for noticing, tending and searching today, so no other
caste lists them. Not drawn here: the ridge a buried Trooper pushes up, the cone of a
Scout's searching eye, a Scout's own discs and a Royal's missiles (a replay has the last two).

**Something on its mind** (#4061, `../city/scoutMien.ts`). Those clips hold the records core's
attention leaves (#4059), and core's own `expressionOf` says the mood. `replay:curious:<scene>`
is the real thing: core's senses, choices and walking with nobody about, the blue post standing
where there is something to see. Scenes: `smoke startle hit roof slope crowd` (sixteen).
A run that keeps no evidence, as every run of the game's own without `colony=reference`, shows none of it.

| Cue | How it is told from the rest |
|---|---|
| Curious | Eye first, then the shell cocks, then one claw comes loose: the one it does not strike with, and leant away from the side it hangs to when hurt |
| Feeling at a thing | That claw out and back twice, only once it is there and with 2.1 m or more clear before it |
| Startled | Back a little, then low with both pincers before its eye. A hit throws it further back, claws open |
| Two things | A look back at the first, once |
| Lost it | A look each way, once |
| Nothing | Eye still, then elsewhere, each in its own time; at some stops it wipes its eye |

**Replays** play 20 s of core's own rules, in a town and a run made for the viewer, with the
player standing still and unkillable: `replay:swarm:<gap|escape|lure|soldier>:<n>`,
`replay:soldier:<m>`, `replay:trooper:<m>`, `replay:enforcer:<m>`, `replay:royal:<m>`,
`replay:sky:<s>`, `replay:regis:<kind>:<m>`, and `replay:orders:<m>` and
`replay:royalorders:<m>`, the Soldier's and the Royal's with a mind kept. The arguments are those of the `?shot…=` words;
`swarm=`, `colony=`, `bigger=`, `wave=` and `invidbleed=` count too. A pose may stand beside one.

**The colony with nobody there** (#4065, #4070, `colonyReplay.ts`, `tools/invid/swarm/README.v2.md`).
`replay:observe:<script>[:<n>[:<id>]]` is five minutes of the town by the link's own `colony=` and
`swarm=`; `seen` has a blast in sight of one Scout every minute, and the eye goes to that one.
`replay:blind:<blast|fall|order|cell|seen|mixed|quiet>:<x|y>` are pairs from one start, one side of each with the
colony: nothing here says which (`seen`, `mixed` and `quiet` run the full five minutes). No post stands where a thing happens. These play the tools'
own town (`tools/invid/swarm/v2/colony.scene.ts`), which only this viewer fetches.

## Captures

No sound and no labels: a capture has neither, and `--no-hud` hides the panel.

```
npm run build
npm run shot -- invid-pose-patrol-notice --frames 5 --every 12
npm run shot -- invid-pose-patrol-notice-street --frames 5 --every 12
npm run shot -- invid-pose-lineup
npm run shot -- invid-pose-curious --frames 6 --every 10
npm run shot -- "biome=earth&cityseed=5&intro=0&scout=off&invidpose=replay:curious:smoke&poseat=5000" --at 6 --no-hud
npm run shot -- "biome=earth&cityseed=5&intro=0&scout=off&invidpose=trooper:rise&poseat=2000" --at 6 --no-hud
```

The first two are one pair of sequences, close and from the street, frame for frame. Never
`--upload` them: enemy designs are not posted.

Orders, each beside what it must not be taken for (firing, shields, pods, landing, climbing
out), from down the street: `invid-orders-soldier`, `-royal`, `-royal-pods`, `-royal-land`,
`-soldier-heeds`, `-trooper`, `-trooper-dig`, `-enforcer`, `-replay`, with
`--no-hud --frames 5 --every 20`. Held with `poseat=`, the light at a Soldier's fist can be
drawn far too big: it is sized by where the eye was before. Play it instead.

## Adding a pose

One entry in the caste's file in `clips/`; the link, the panel and the tests pick it up. It is
given a body stood where it is by then and returns that record with whatever makes the pose,
by `ms` alone: no clock, no dice. `speed`, `turn` and `high` move it; `quarry` puts the post
where whoever it is after, or has hold of, is. That is all the Shock Trooper's grab and throw
(#4073) should need, once its view draws it. New layers of expression belong in the game's
own views (`src/render/city/*Moves.ts`), and show here as soon as they read the record.
