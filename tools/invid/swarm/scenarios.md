# The swarm's obstacle course

Every case of the frozen protocol (`protocol.md`), staged on the real town and
played by the runner, with its events for the scorecard (#3504). `--arm A`,
`--arm B` (#3507) and `--arm C` (#3509, live Soldier orders with B's weights and
neighbor view) play the reference weights (`README.md`).

```
npx tsx tools/invid/swarm/scenarios.ts                                # 1 town, 1 and 5 Scouts
npx tsx tools/invid/swarm/scenarios.ts --towns 4 --sizes 1,5,16 --out test-results/swarm.jsonl
npx tsx tools/invid/swarm/scenarios.ts --kinds decoy,cascade
npx tsx tools/invid/swarm/scenarios.ts --case development-01/decoy-throw-side/n5l0/twin
```

Out come JSON lines: the build, one line a case with both of its sides, and a
summary. Each side has its id, its digest and the command that replays it. It ends
in failure if any side is `invalid`, missing or counted twice. A town without the
ground for a case is `ineligible`: listed, never played as something else.

| File | What it is |
|---|---|
| `scenarios.ts` | Stages, plays, checks and reports; the command |
| `scenarios.sites.ts` | Where in a town each kind can be played, and the scripts |
| `scenarios.validation.ts` | The scripts of the validation split (#3512), written and tried on development towns |
| `scenarios.final.ts` | The scripts of the final split (#3513), written and tried on development towns |
| `scenarios.ground.ts` | What is read of a town: ways, sight lines, room to stand |
| `scenarios.events.ts` | The event adapter: a run's ticks to the scorecard's events |

## The pairs

A case is played beside another at the same town, stream and size: a decoy or a
pulse beside its control, any other beside itself left for right. The mirror is at
the same place if the town allows it, else at another in the same town.

| Kind | What happens | Beside it |
|---|---|---|
| `pursuit` | Jogs 60 m down the main street, in sight, and stands | The other way down it |
| `routes` | Seen beside a house, goes in behind it. Both ways round, the longer at most twice the shorter | From the other side |
| `choke` | Stands past an opening 5.1 to 8.4 m wide, in sight | From the opening's other end |
| `blocked` | Stands in sight past what can be seen past and not walked past | From the block's other side |
| `tend` | Walks 27 m into sight of a Scout bent over a Flower of Life | From the other side |
| `lost` | Seen, sprints on into the dust. Escape | Left for right |
| `escape` | Rolls in behind a house, cuts the engine, walks off behind something else. Escape | Left for right |
| `decoy` | Throws a cracked cell to one side, walks the other way | The same throw, sealed |
| `cascade` | One shot of the hand blaster, felt by the nearest Scout alone | The same shot, felt by all |
| `sealed` | Stands in a house's room, seen through its window. No way in: any contact is a fault | Along the same wall |

## Truth and what they have

`truth` is worked out from the town and the quarry's body. `agents` is read off the
Scouts' own records. `measures` is the scorecard's. `PROVENANCE` in `scenarios.ts`
says which each field is.

The adapter works out each Scout's senses again, from where it stood. One that is
sure of a quarry its eyes could not see, or takes up a place it neither saw nor
felt, is a `leak`. One that goes too far in a tick, or stands inside something, is `illegal`. Either voids the encounter, as does a second play that goes another way.

`spread` (cascade only) sets the run beside the same one with no shot fired. The
first tick a Scout is anywhere else, or faces another way, is when it was stirred;
nothing else differs, so the shot is the cause. `by` is what it had of its own by
then: the pulse, sight of the quarry, or only the `others`. The last is what spread
from Scout to Scout, and it is reported, not scored.

`truth.thrown` lists every time a Scout up against a thin trunk or barricade was put
out on its far side, further in a tick than it can go. The game did that until #3554,
up to 5.5 m and most at `blocked` and `choke` with a crowd, so the numbers below, from
before it, have such jumps in them. Now it should be empty. It is counted and voids
nothing; the same jump from anywhere else is `illegal`.

## What ships, on four development towns

2026-12-28, main `dbddb26`, at 1, 5 and 16 Scouts, means over 4 towns. Too few to
judge by: it says that the course can tell things apart, and no more.

| Kind | Made contact (share) | Else |
|---|---|---|
| `pursuit` | 1.0, 1.0, 0.6 | The rest of 16 are kept off by those in front |
| `lost` | 0, 0, 0 | The quarry gets away every time |
| `escape` | 0, 0.3, 0.4 | It gets away from one Scout always, from 5 in one of 4, from 16 never |
| `decoy` | 0.3, 0.3, 0.4 | All go for the cracked cell, and are over it about 37 s after it goes quiet. Sealed: none do, and 1.0, 1.0, 0.8 make contact |
| `cascade` | 1.0, 0.5, 0.5 | Felt by all: 1.0, 1.0, 0.9. With 5, nobody was stirred by the others alone; with 16 about 3 were, by what is shared already (who looks where, who tends what, bodies) |
| `sealed` | 0, 0, 0 | As it must be |

## What it cannot show

- **A sealed cell cannot be thrown in the game**, only put down at one's feet. The
  decoy's twin is the same throw with a calling time of 0.
- **No pulse reaches all of them but an engine's.** The cascade's twin is the same
  shot, felt as far off as an engine.
- **The town is open ground**, so no opening is the only way in. An opening counts
  if every other way is at least 1.3 times as long, for every one of them. A block
  counts if the way round is at least 1.15 times the straight line.
- **What a block is made of** is trunks, posts, barricades and the like: Scouts see
  past those. By air is open to them there as in the game.
- **The reserve scripts are not written.** They are named in `protocol.ts` and are still to
  be made, before those towns are opened. The command here opens development towns alone;
  `first.ts` opened validation's, to pick a candidate (#3512), and `final.ts` the final ones.
- **`sealed` is sealed to claws.** A Soldier can go indoors, and its laser is no contact.
  In there its sight is held to its reach alone: the adapter does not work out the rooms.
- A site needs room for 16. At 20 or 50 a case with less room is `invalid`, and says so.
- An escape counts from the start of the run, by the protocol's own rule (20 s out of
  all their senses and 60 m off). The encounter ends there.
- A legal contact's distance is held to the claw's reach: the runner has judged it
  before bodies are kept apart, and up to 0.09 m can come of that.
