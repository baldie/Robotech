# The colony's cases, played (#4063)

What [`scorecard.md`](scorecard.md) plans, staged in the real town, played in every arm and told as
the events it scores. Development towns only; nothing here opens another. Offline tools: no game code
changed, and Earth's Directed C plays as it did.

| File | What it holds |
|---|---|
| `trial.scripts.ts` | The 36 scripts, four a kind, as data. `scriptHash` is what the manifest pins |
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

- A `link` is told only when a Scout **came to a choice** with a neighbor on the move in its view. To have
  been able to see one is not enough.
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
seen the one before it move first, and it does not move as soon in the blind runs. Only the first tick
that differs is judged: after it, the two are different days.

RESULTS
