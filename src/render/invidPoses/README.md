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
| `scout` | `patrol notice tend search chase windup flinch limp down land` |
| `soldier` | `patrol point windup flinch duck down` |
| `trooper` | `patrol chase rise windup flinch land down` |
| `enforcer` | `patrol look turn windup chin flinch down` |
| `royal`, `royalgreen` | `patrol watch point windup pods guard land flinch down` |

**An order, and a thing noticed** (#4060), which the game draws only where the colony keeps a
mind (not yet: #4065). The Scout's are #4061's.

| Caste | Poses |
|---|---|
| `soldier`, `royal`, `royalgreen` | `orders`: calls, then points at the place |
| `soldier`, `trooper`, `enforcer` | `heed`: called from its left, sent to its right. `lost`: its leader falls |
| all but `scout` | `wonder`: something it cannot make out. `start`: something strong, all at once |

Only the Scout has poses of its own for noticing, tending and searching today, so no other
caste lists them. Not drawn here: the ridge a buried Trooper pushes up, the cone of a
Scout's searching eye, a Scout's own discs and a Royal's missiles (a replay has the last two).

**Replays** play 20 s of core's own rules, in a town and a run made for the viewer, with the
player standing still and unkillable: `replay:swarm:<gap|escape|lure|soldier>:<n>`,
`replay:soldier:<m>`, `replay:trooper:<m>`, `replay:enforcer:<m>`, `replay:royal:<m>`,
`replay:sky:<s>`, `replay:regis:<kind>:<m>`, and `replay:orders:<m>` and
`replay:royalorders:<m>`, the Soldier's and the Royal's with a mind kept. The arguments are those of the `?shot…=` words;
`swarm=`, `bigger=`, `wave=` and `invidbleed=` count too. A pose may stand beside one.

## Captures

No sound and no labels: a capture has neither, and `--no-hud` hides the panel.

```
npm run build
npm run shot -- invid-pose-patrol-notice --frames 5 --every 12
npm run shot -- invid-pose-patrol-notice-street --frames 5 --every 12
npm run shot -- invid-pose-lineup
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
