# The colony scorecard (#4055)

How the second study will be judged, settled before anything is tuned
([`../colony-v2.md`](../colony-v2.md) sections 6 to 9). It asks whether the Invid behave like
insects that notice what is near them. It pays nothing for catching the player, for
difficulty, for a formation or for a gesture (Decision 0021). v1's protocol and results are
untouched.

The tests here use made-up encounters. [`trial.md`](trial.md) (#4063) plays the real ones on development
towns and turns them into these events; #4067 locks it.

| File | What it is |
|---|---|
| `scorecard.plan.ts` | Arms, scripts, comparisons, every number. `FROZEN` is hashed, and a test pins the hash |
| `scorecard.staging.ts` | What a case gives its Invid to notice, and whether it is fair |
| `scorecard.reduce.ts` | One encounter's events to facts, with the faults and what caused what |
| `scorecard.axes.ts` | Facts to the five scores |
| `scorecard.judge.ts` | One arm's card, two arms' verdict, `claims`, `parity`, `headroomFaults` |
| `scorecard.manifest.ts`, `.json` | The 72 towns kept back, and what has to be pinned before one opens |
| `scorecard.locked.json` | The lock, `cb5e6d91a08f3a04`: what a search and its final run go by (#4297) |
| `scorecard.checks.ts` | Made-up colonies, sound and broken |

```
npx tsx tools/invid/swarm/v2/scorecard.ts --controls
npx tsx tools/invid/swarm/v2/scorecard.ts --cell development-01/relay/n5l0 --temper herd
npx tsx tools/invid/swarm/v2/scorecard.ts --check
npx tsx tools/invid/swarm/v2/scorecard.ts --check my.manifest.json --stage locked
npx vitest run tools/invid/swarm/v2/scorecard
```

## Chances are staged, not observed

A `Staging` says beforehand what happens, who can sense it and how far off it is, from the town
and the starting places alone. Every share is out of that list. A Scout that died, wandered
off or never noticed has missed its chance; it is not left out. One cue sensed five ways, or
told five times, is one chance.

Every arm is played as Directed for the first 5 s, the **handover**, and no cue comes before
it. So all arms are exposed from the same places. `before` hashes the world at that moment, and
arms that differ there are no pair.

A staging nobody could do well by (no witness, no way there, no time before the end) is a
fault. The site is ruled out for every arm; it scores neither 0 nor 1.

## The five axes

Each is 0 to 1 and all five count the same. Times are from `NUMBERS`. A *notice* is a spell of
turning to, going to or backing from a patch, 0.2 s or longer, after 1 s without one.

| Axis | Runs scored together | Out of | What earns it |
|---|---|---|---|
| Responsive | `notice`: the cue, the same run without it, the same cue out of all sense | each witness | Notices within 1 s (nothing by 4 s), and is done with it in time |
| Collective | `relay`: a chain of three that can each see only the next; the same with neighbors muted; with the last link hidden; with the cue in sight of all | the second and third in the chain | Half for noticing by way of the one before it, half for then getting to the patch. Taken off: whatever it did anyway in the muted run, and past the hidden link |
| Adaptive | `falseAlarm`: four harmless alarms 6 s apart, then a danger; the same without | each witness | A third each: the fourth holds it for less time than the first, it is calm before the danger, it answers the danger. All of it times how promptly it noticed the first |
| | `leaderless`: the Soldier killed after a call; the same with it alive | each follower | It followed, went on following while the leader lived, and within 10 s of the loss (nothing by 30 s) is at something of its own |
| Plausible | `watch`: five minutes with nobody there, quiet and disturbed | each Scout; each cue | Half for its own life: plants (whole at 10% of its time) and new places (whole at 2.5 a minute). Half for cues that somebody near took up and was done with in time. Both times how steady it is |
| Competent | `reach`: a patch behind something; the same with no way there | each run | Somebody gets there by a short way with little time wasted, and all are done with it. With no way there, they give up |

"In time" is as long as the cue lasts, one and a half times the walk, and one whole search (35 s).

Everything is also cut by **unfounded** noticing: noticing with nothing to account for it, in
any run of the cell, controls included. One second of it for each Scout takes all.
Quiet runs count it from start to end, so a Scout that looks up now and then cannot be right by
luck.

`encounter`, `getaway`, `bait` and `passing` have a player in them. In `passing` something goes off before
two Scouts while the player is still out of everybody's sight (#4297), so curiosity has its say first. They feed the guardrails and **are
never scored**.

## What caused what

Worked out in `spellsOf`, whatever the adapter or a Scout says of itself, in this order:

1. **direct**: it sensed the cue itself in the last 4 s;
2. **order**: a Soldier's words had reached it;
3. **social**: it was given the sight of a neighbor that had noticed at least 0.1 s before,
   with a cause of its own;
4. **none**: unfounded. All turning on one tick gives nobody a cause.

A second look within 4 s of the last one keeps that one's cause. An adapter has to tell an `exposure`
again whenever the cue is sensed anew, and at least every second while it still is.

## Broken colonies

`--controls`, all eight towns. These are made up, and show the scorecard's behaviour, not the game's.

| | Composite | Responsive | Collective | Adaptive | Plausible | Competent |
|---|---|---|---|---|---|---|
| Sound | 0.991 | 1.000 | 1.000 | 0.979 | 1.000 | 0.975 |
| Dull (slow, no word passed on) | 0.480 | 0.577 | 0.000 | 0.527 | 0.541 | 0.754 |
| All turn when one does | 0.296 | 0.511 | 0.000 | 0.170 | 0.300 | 0.498 |
| Always chase, always freeze, turn together, spam, jitter | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |

"All turn when one does" keeps some score from cases with one Scout, which cannot herd. Added to a
sound or a dull colony it raises no axis.

| Trick | What stops it |
|---|---|
| Damage farming | `hurt` is read by the guardrails alone, and those are two-sided |
| Pose spam | `pose` is read by nothing. Rapid looking is one long spell, unfounded in the quiet run |
| The same thing told again | One chance a cue. A second record of a case, or one town's run given as another's, breaks the card |
| Deaths that disappear | Every Invid's time has to be told without a gap to its end or its `down`; the dead keep their chances and lose them |
| Better than possible | Arriving sooner than it could walk, or sensing what was hidden or over, is a hard failure |

## Verdicts

A score is averaged over sizes, then kinds, then axes, within a town. **The town is the
sample.** The 95% range of the paired differences is the wider, at each end, of v1's t range and of
4,000 redraws of whole towns with a fixed seed. Redrawing alone is too narrow for a dozen towns.

| Outcome | When |
|---|---|
| **rejected** | The arm put forward leaked, cheated, struck blind, obeyed a false order, or replayed differently |
| **inconclusive** | A run missing, broken or unmatched, too few towns, the control at fault, or a range too wide to say |
| **negative** | The range shows an axis worse by over 0.02, a guardrail outside its band, or a gain of 0.03 ruled out |
| **positive** | Gain at least 0.03 with its range above 0, no axis down more than 0.02, every guardrail's whole range inside its band |

The guardrails, against Directed on the same cases, are the shares of encounters with any
damage, an escape or a legal contact, the share of Invid lost, damage as a share of starting
health (±0.05 each), and duration (±0.10 of the horizon). Easier is as bad as harder.

| Comparison | Arms | What it can say |
|---|---|---|
| `overall`, `handset` | Directed with the candidate, or with v2 as set by hand | Better or not, by the rule above |
| `learning` | Hand-set with the candidate | Learned, only if its range is above 0 **and** `overall` is positive |
| `social` | Candidate with its neighbors muted, or not, on `relay` | Word passes between Scouts, if the range is above 0 and at most 0.05 answered past the hidden link |
| `orders` | Candidate with orders muted, or not | What orders add. The Soldier stands there in both. Programmed, never emergent. Without `leaderless`, which a muted arm must lose |
| `interplay` | Both muted, or orders alone | Whether word passes with no orders at all |
| `replacement` | Five Scouts, or four and a Soldier | A cost, described with no verdict. Two bodies differ, so it shows no cause |

The control is `directed`, which is what plays today, never v1's `shipped`. Sizes are reported apart. 20 and 50
are simulation only and never judged. `claims` puts no word to emergence and changes no default.

## Towns and scripts

| Split | Drawn | Played | Opened by |
|---|---|---|---|
| development | v1's 24, which #4053 measured | 8 to a verdict | anybody |
| validation | 16 | 8 | a manifest that is `picked` |
| final | 24 | 12 | the same |
| reserve | 32 | 12 | the same, and saying how the final towns were spoiled |

The 72 kept back are drawn from one number, passing over every seed v1 drew for any split. v1's
seeds are known here by their hashes, so none of its shut towns was opened to do it. Each split
has a script of its own of every kind, none of them v1's. **No protected town
has been played.** Their ground has been read, by the pilots.

1. `reserved` (`scorecard.manifest.json`): seeds as hashes, everything else empty.
2. `locked` (now, `scorecard.locked.json`, #4297, before any search): each town's layout, each script, the game, tools, both
   hand-made tables and Node pinned by hash; sites whose ground will not do listed with the reason; every
   case staged. No layout may turn up twice, or be one already looked at. The towns played are
   the first that will do in the order drawn: `playedBy` works it out, and nobody picks.
3. `picked`: the one table's SHA-256. `lockHash` stays what it was; a final report gives it.

Before locking, `headroomFaults` has to come back empty on development: at least 0.05 between
Directed and the best that has really been played, and every axis at least 0.2 above each broken control.

## What it costs, and what may go wrong

From #4143's measured pace at four workers (3 and 10 Invid read off between its sizes):

- (Protocol 2, before `passing`; [`pilot.md`](pilot.md) has it measured.) One arm in one town is 54 runs, about 1.6 minutes. Five whole arms in the 12 final towns are about
  1.6 h, and three in the 8 validation towns 0.6 h: both inside two hours.
- One vector in one town of the search is 18 runs (`fitCases`, five Invid). The least search of
  section 9, with one control arm, is about 1.6 h, of the 1.7 h left after 15% is kept back. **That is tight.**
  Slower v2 senses would not fit, and `fitCases` would have to shrink before the lock.
- **The bands are narrow for so few towns.** For ±0.05 to hold, the town-to-town spread (standard deviation) of
  a difference has to be under 0.079 in 12 towns, 0.060 in 8. Shares of nine encounters
  a town may well spread more. #4067 found no spread at all, for no colony choice was ever made in them.
  `passing` is there for that ([`pilot.md`](pilot.md)).

## Assumed

- Every bar and time not given in `colony-v2.md` is a guess, to be tried on development and then pinned.
- `watch` has no list of witnesses, since nobody can say who will be near after a minute. Its chance is the cue's.
- Plant and place targets sit above #4053's baseline for plants (3% of the time) and just under it for
  places (2.6 a minute), so there is room to better one and none to gain by running about.
- The handover is `trial.play.ts`'s: the rules change between two steps, 5 s in (#4063).
- A replay may be spot checks: at least one run in 32 made twice. #4143 does one in 16.

## Changing it

Bump `VERSION`, pin the new hash in `scorecard.test.ts`, write the manifest again with `--reserve`, and add a
line here with the reason and whether any result had been seen.

- **4** (2026-12-31, #4297): `passing`, a fourth kind with a player, since no weight had a say in the other three; and 32
  reserve towns drawn, not 24, since the reserve's `relay` wants a raised yard and found one in 11. The other
  splits' towns are the ones they were. No bar moved. Development runs had been scored; no protected town had been played,
  but the ground of the first 64 had been read by #4067's pilot.
- **3** (2026-12-31, #4067): the alarms of `falseAlarm` are 6 s apart, not 12. A Scout is fresh again
  after 10 s of quiet, so at 12 nobody could get used to them and a third of that score was out of
  reach. One still at the patch as the next goes off there is no longer taken for quicker than it could
  walk. Development runs had been scored (`trial.md`); no protected town had been read or played.
- **2** (2026-12-31): first version of the second study. No encounter had been scored.
