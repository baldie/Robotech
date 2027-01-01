# Playing the swarm settings side by side

**Directed** (`c`, #3734) is the default on Earth (Options > Experimental > Invid swarm
is gone). `?swarm=current|a|b|c` still work as links for comparisons and tests; any
other word is Directed (`c`). Any of the four comes before `?colony=`
([`colony.mode.md`](colony.mode.md)), so these links never have the colony in them. `current` is the pre-#3734 Scouts.

| | A Scout goes by | Hears a Soldier or Royal Command Battloid |
|---|---|---|
| Current (`?swarm=current`) | the pre-#3734 order | yes |
| A (`?swarm=a`) | a table of weights, alone | no |
| B (`?swarm=b`) | the same table, and the Scouts it sees | no |
| C (default, `?swarm=c`) | as B | yes, by the normal rules |

A and B are deaf to orders only so they can be compared: leaders still walk, call,
point and shoot. With no leader about, C plays as B. The weights are `reference`,
set by hand: **nothing here is learned** (#3512 is the first training run). The
table is `SWARM_TABLE` in `src/core/earth/swarmOption.ts`; if it is ever not wholly
right, the Scouts are the shipped ones.

Earth has no shared worlds, and a shared world takes nothing from a page's link or
menu, so this is solo.

## Links

Put one after the game's address. A row is one town, one start, one count of Scouts:
only the setting differs. Change the `5` after the scene for 1 to 15 Scouts. Reload the
page to start again from exactly the same place.

**gap**: the Scouts come at you through an opening one of them fits through.

- `?biome=earth&intro=0&cityseed=5&shotswarm=gap:5&swarm=current`
- `?biome=earth&intro=0&cityseed=5&shotswarm=gap:5&swarm=a`
- `?biome=earth&intro=0&cityseed=5&shotswarm=gap:5&swarm=b`
- `?biome=earth&intro=0&cityseed=5&shotswarm=gap:5&swarm=c`

**escape** (engine-off escape): behind a house on the running Cyclone, Scouts converging on the
engine pulse. Press Use (`E`) to dismount and cut the engine, then jog straight ahead behind the next block.

- `?biome=earth&intro=0&cityseed=5&shotswarm=escape:5&swarm=current`
- `?biome=earth&intro=0&cityseed=5&shotswarm=escape:5&swarm=a`
- `?biome=earth&intro=0&cityseed=5&shotswarm=escape:5&swarm=b`
- `?biome=earth&intro=0&cityseed=5&shotswarm=escape:5&swarm=c`

**lure** (cell diversion): three canisters on your belt. Hold Use to throw one, then leave the other way.

- `?biome=earth&intro=0&cityseed=5&shotswarm=lure:5&swarm=current`
- `?biome=earth&intro=0&cityseed=5&shotswarm=lure:5&swarm=a`
- `?biome=earth&intro=0&cityseed=5&shotswarm=lure:5&swarm=b`
- `?biome=earth&intro=0&cityseed=5&shotswarm=lure:5&swarm=c`

**soldier** (Soldier removal): a Soldier 36 m down the street with the Scouts. Four shots of the hand
blaster bring it down.

- `?biome=earth&intro=0&cityseed=5&bigger=waves&shotswarm=soldier:5&swarm=current`
- `?biome=earth&intro=0&cityseed=5&bigger=waves&shotswarm=soldier:5&swarm=a`
- `?biome=earth&intro=0&cityseed=5&bigger=waves&shotswarm=soldier:5&swarm=b`
- `?biome=earth&intro=0&cityseed=5&bigger=waves&shotswarm=soldier:5&swarm=c`

A normal run of waves works too, from the fourth here:
`?biome=earth&at=chase&intro=0&cityseed=5&bigger=waves&wave=4&swarm=b`. Add
`&death=off` to any link to live through it.

## What to look for

1. **Let them see you, then get out of sight** behind a house. The settings part where a
   Scout has a choice: what to chase, where to look next, where to walk next. While it
   can simply come at you it does so in all four: stand still in `gap` and they are
   the same, step for step.
2. **Engine-off escape (`escape`)**: wait a beat so Scouts feel the engine, then dismount to cut it
   and slip straight ahead behind the next house. Do they converge on where the engine died, spread
   over nearby hiding places in B/C, and still let you get away?
3. **Cell diversion (`lure`)**: throw a canister down the street and walk the other way. Does the
   cracked cell still pull the pack and give you a clean exit in all four settings?
4. **Soldier removal (`soldier`)**: in C (default), take the Soldier down while Scouts are on their
   way. Do they stop briefly (`lost` pause), look about, and fall back to their own eyes?

## A capture

```
npx tsx tools/invid/swarm/playtest.ts --scene lure --setting b --out test-results/lure-b.json
npx tsx tools/invid/swarm/playtest.ts --link "?biome=earth&cityseed=5&…" --seconds 30
npx tsx tools/invid/swarm/playtest.ts --links --scouts 8
```

It plays the page's own rules and start without a screen, with fixed hands (`HANDS`), and
writes the link, setting, revision, weights by name and checksum, seed, hands, start and:

- `events`: a line when what a Scout goes by changes or it makes a choice. `direct` is
  what its own senses have, `local` the Scouts it sees, `order` whose word it is under
  and what that is, `action` what it is about, `chose` each instinct's part in a choice.
- `orders`: what a leader said, and who took it in. `delivered` is false in A and B.

At most 2,000 lines of each (`dropped` counts the rest) and 120 s. It is not a recording
of a browser session: the game itself logs nothing. `inForce` and `why` say so if the
weights were refused.
