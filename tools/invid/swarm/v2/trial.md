# The colony's cases, played (#4063)

What [`scorecard.md`](scorecard.md) plans, staged in the real town, played in every arm and told as
the events it scores. Development towns only; nothing here opens another. Offline tools: no game code
changed, and Earth's Directed C plays as it did.

| File | What it holds |
|---|---|
| `trial.scripts.ts` | The 40 scripts, four a kind, as data. `scriptHash` is what the manifest pins |
| `trial.lay.ts`, `trial.quarry.ts` | Where each finds ground: nobody there, and with a player |
| `trial.sites.ts` | A town's sites, found once, and whether a case is fair |
| `trial.play.ts` | One case in one arm: Directed for 5 s, then the arm's own rules |
| `trial.tell.ts` | The metrics adapter |
| `trial.cause.ts` | Whose doing a thing was, and chains of three |
| `trial.controls.ts` | Five things that must not be taken for a swarm, or a mind |
| `trial.report.ts`, `trial.ts` | What came of it, and the command |

```
npx tsx tools/invid/swarm/v2/trial.ts --case development-01/relay/linked/n3l0 --arm candidate
npx tsx tools/invid/swarm/v2/trial.ts --case development-01/watch/stirred/n5l0 --arm reference
npx tsx tools/invid/swarm/v2/trial.ts --arms directed,reference --towns 4 --workers 4 --out test-results/trial.jsonl
npx tsx tools/invid/swarm/v2/trial.ts --arms candidate,socialMuted,orderMuted,bothMuted --towns 2 --sizes 5 --kinds relay,leaderless --workers 4
npx tsx tools/invid/swarm/v2/trial.ts --chains 3 --towns 24
npx tsx tools/invid/swarm/v2/trial.ts --controls all --towns 4
npx tsx tools/invid/swarm/v2/trial.ts --ground all --towns 24
npx vitest run tools/invid/swarm/v2/trial
```

- A case is `<town>/<kind>/<variant>/n<all>l<Soldiers>`. `--case` prints its staging, every episode and
  whose doing it was. The same revision and Node version give the same digest.
- `--from a.jsonl,b.jsonl` reports runs again without playing them. `--weights file` puts another pair
  of tables forward: `{ "table": …, "curious": … }`. Never commit a run.
- `--ground` asks any split's scripts of a development town's ground. Nobody is played.

## What is staged

| Asked for by the ticket | Where |
|---|---|
| One witness, a visible relay, a hidden middle link, a common cause | `relay`: `linked`, `muted`, `broken`, `common` |
| Quiet baseline | `quiet` in `notice`, `falseAlarm`, `watch` |
| Novelty and recovery | `falseAlarm` |
| Changing decoys | `bait`; control `decoys` |
| Obstruction | `reach`, `open` and `shut` |
| Escape with the engine off | control `silent` |
| Danger while inspecting | control `interrupted` |
| Leadership loss | `leaderless` |
| Five minutes with nobody there | `watch` |

- **One start.** Every variant and arm of a cell begins as the same run. `before` hashes the world at the
  handover, and a test holds it equal. They are stood in place until the first cue.
- **Same bodies.** Taking the others out of a Scout's view, or a Soldier's words out of its hearing, are two
  separate switches put on at the handover. Bodies, booked plants and shared hiding places stay.
- **The hidden link** is one pair: the third never sees the second, by the dust's own question
  (`stormHides`), wherever they walk. Nothing else is hidden.
- **Cues have the game's own numbers** for a round, a pane, a flock, smoke, a blast and a fall. `wisp`,
  `plume` and `throb` are the tools' own: a relay needs a cue that ends at its first witness.
- **On their way.** In a chain, the second and third are already bound for a place ahead of them.
  Without that they turned their backs at once, and hardly any trial was fair.
- **Put back.** For each repeated alarm the witnesses stand where they first stood, with all they remember.
- **The player** is hands on a clock, and in development runs on to the end. One that stopped was caught in
  every arm and told the guardrails nothing.

## What is told, and what is not

- A `link` is told only when a Scout **came to a choice** with a neighbor on the move in its view, or its mind went
  to what it saw one look at (#4297). To have been able to see one is not enough.
- An `exposure` is the game's own answer to what it sensed. Older senses (a cell, a plant) count too.
- What it is still at after an order wears off is the order's.
- **Resting is not being stuck.** `jammed` is a Scout that means to go on, has more than 1.5 m to go and
  did not get half as far as its pace, with a body or a wall in the way. Standing at a place, at a plant
  or at its quarry is not. `maybe stuck` in a report is [`../jams.md`](../jams.md)'s finding.

## Whose doing

| Cause | When |
|---|---|
| `commanded flank`, `commanded` | A Soldier's words sent it, round one side or not |
| `common cause` | Two or more sensed the same cue within a second |
| `own senses` | It alone did |
| `passed on` | It noticed after one it saw, and in the muted run it does not |
| `unproven` | The same, with no muted run beside it, or it noticed there too |
| `the player` | With a player there, and nothing staged that accounts for it |
| `unfounded` | Nothing accounts for it |

Only `passed on` can ever be the swarm's own, and one run makes it a `candidate` at the most.

**A chain** is six runs: with its cue and without, each as it is, with nobody in view, and with the last
link hidden. A Scout was moved *by sight* only if the cue moved it, it never had the cue, it had
seen the one before it move, or stand at something, first, and it does not move as soon in the blind runs. What it sees as a
step begins it can go by in that step (#4297). Only the first tick
that differs is judged: after it, the two are different days.

## What came of it

Before #4297, which gave Scouts the sight of each other's notice; [`pilot.md`](pilot.md) has it since.

Development towns, at `39f21ff5` (2026-12-31), Node 22.24. `reference` is the hand-set v2.

**Coverage.** Four towns, every size to 16, 216 cases in each of two arms: all could be played, 104 of
104 cells whole in both and begun alike. No hard failure, nothing sensed that was not staged, nothing
unfounded, no room run out in the ledger. The 432 runs took ten minutes at four workers.

| | Composite | Responsive | Collective | Adaptive | Plausible | Competent |
|---|---|---|---|---|---|---|
| `directed` | 0.260 | 0.000 | 0.000 | 0.500 | 0.801 | 0.000 |
| `reference` | 0.652 | 1.000 | 0.000 | 0.833 | 0.801 | 0.625 |

These are no verdict: four towns are too few, and nothing is locked.

**Whose doing** (`reference`): 796 stretches by a Soldier's order, 214 by a common cause, 86 by a Scout's own
senses, 11 the player's, and **none passed on**. Of 513 choices about something noticed, those in view changed none.
Scouts rested 4.7% of the time and were stuck 0.1%; 90.8% of it they walked.

**Chains**, all 24 towns, six runs each:

| | Fair trials, first link | Moved by sight | Fair trials, second link | Moved by sight | Whole chains | Hidden link leaked |
|---|---|---|---|---|---|---|
| 3 Scouts | 23 | 8 | 5 | 0 | 0 | 4 |
| 5 Scouts | 23 | 12 | 10 | 1 | 1 (`development-12`) | 3 |

So one Scout does change where another goes, 2 to 4 s later, by being seen and by nothing else. What
changes is the next place on its rounds. **It never takes notice**, and it seldom goes further than one
link. In seven chains the third moved with its link hidden too: it was a booked plant or a body, and
without that control they would have looked like propagation.

**Sight and orders switched apart** (four towns, 5 Invid): with the words muted nobody is told anything and
`leaderless` falls from 1 to 0; with sight muted no score moves.

**Controls**, eight towns, all as they have to be: a flank by order, an engine they all feel, a blast on the way to
some smoke, three cells in turn, and a rider who cuts the engine. The rider got away in 4 of 8, which is told and not asked for.

## For #4067, before anything is locked

It came to no lock: [`pilot.first.md`](pilot.first.md) says why, and [`pilot.md`](pilot.md) what has been mended since. These were its questions.

- **The collective axis is at 0 whatever the weights.** It asks that a Scout *notice* because of a neighbor.
  A Scout's attention starts from its own senses alone; neighbors only weigh in a choice it has already come to. Either the
  axis has to count movement, as chains do here, or v2 needs a way to notice a neighbor. As it is, `headroomFaults` has to fail.
- **Nobody could get used to an alarm.** The alarms were 12 s apart and a Scout is fresh again after 10
  (`ATTENTION.recover`), so `used` was 0 in every cell, for any weights: a third of `falseAlarm`. Protocol 3
  has them 6 s apart ([`pilot.first.md`](pilot.first.md)).
- **`notice` is at the top already** by hand, and `leaderless` in today's Directed: nothing there to learn.
- **`reach` can be learned.** The hand-set Scouts go to a patch 25 m off and not to one 30 m off.
- **A cue over in an instant is forgotten in two seconds**, before anybody could walk to it.
- **`relay-rise` has ground in 14 of 24 towns** (a raised yard, 0.3 m), and the reserve plays 12 of 24.
  Every other script had ground in all 24.
- **`casualties` is 0 in every case**: no script has the player kill anybody.

## Assumed

- The distances, waits and places in `trial.scripts.ts` are guesses, tried on development ground.
- Protected scripts were only laid out on development ground. No Invid has played one.
- A claw takes a third of the player's health and a laser all of it, once in each spell of invincibility, though the
  player cannot die here.
- `escaped` is v1's: out of every sense for 20 s and 60 m off. In `passing` that only counts from when somebody is first
  roused: one that nobody ever looked for has not got away.
