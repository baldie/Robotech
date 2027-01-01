# The colony with nobody watching (#4053)

Five minutes of the real Earth town with ordinary Scouts in it and **no player at
all**: the scene [`../colony-v2.md`](../colony-v2.md) section 6 asks for before
anything is tuned. It is quiet, or disturbed on a script. Everything is in this
folder, beside the runner of #4051; no game reaches it, and Directed C is what plays. The Invid
pose viewer shows the same town (`src/render/invidPoses/colonyReplay.ts`, #4065), so what it imports stays free of Node.

| File | What it holds |
|---|---|
| `unobserved.ts` | A run with nobody in it, and every sign that there was somebody after all |
| `disturb.ts` | The disturbances and the scripts |
| `colony.scene.ts` | A case, its start, and one tick of it |
| `colony.ts` | Plays one without a screen and measures it |
| `watch.ts`, `watch.page.ts` | The same one on the game's own page, by its own shot camera |
| `towns.ts`, `towns.json` | Fingerprints of the 24 development towns as the game lays them now |
| `baseline.jsonl` | What Directed C did, one line a case, with the command that replays it |

## Commands

```
npx tsx tools/invid/swarm/v2/colony.ts                                      # every script, one town, 5 Scouts
npx tsx tools/invid/swarm/v2/colony.ts --case development-01/mixed/n5 --twice
npx tsx tools/invid/swarm/v2/colony.ts --towns 4 --scripts quiet,mixed --sizes 1,16 --out test-results/colony.jsonl
npx tsx tools/invid/swarm/v2/watch.ts --case development-01/flower/n5 --at 100 --on 1
npx tsx tools/invid/swarm/v2/watch.ts --built --case development-01/quiet/n5 --at 60 --camera "0:2:0,60,0,-40"
npx tsx tools/invid/swarm/v2/towns.ts --check
```

- A case is `<development town>/<script>/n<Scouts>`: 1, 3, 5, 10 or 16, and 20 or 50 offline.
- `--twice` plays it again with the missing player's placeholder elsewhere, and fails if
  anything at all differs. `--out` adds each Scout's own numbers.
- Any fault makes the exit code 1. Five minutes take about 5 s with 5 Scouts, 13 s with 16.
- Replay at the same revision and Node version. `moved` in a record says the town is no
  longer the one that was pinned.

`colony.test.ts` has short runs. The whole five minutes are in `colony.sweep.test.ts`,
which `ci:fast` leaves out.

## How there is nobody

It is the game's own `stepRun`, with nobody's hands on it.

- The pilot and any vehicle are taken out of the run, so nothing has a body to meet, an
  engine to feel or a shot to hear.
- The step asks the dust's code whether an Invid can see its quarry before handing it
  one. Here that code always says no for the quarry, and is the game's own for any other
  two. A Scout is given `null`, which is "nobody", not somebody a long way off.
- No waves, no opening, and none of the player's supplies: a cell that is lost turns up
  again *near the player*, which the test of two placeholders found.

A `Run` cannot be without a craft, so its record still holds a point: the placeholder. Two
are tried, and the whole town must end the same but for that record. Each tick is also
searched for a sign of a player: a Scout that sees, chases, strikes, feels an engine or a
shot, or is under orders; a wave; a placeholder that moved; an Invid the quarry was not
kept from. One is enough to fail the run.

A test plays the same start in the ordinary runner with a real player out where no Invid can
tell of them, and every pose is the same on every tick. So leaving the player out changes
nothing else.

**If `core/run.ts` ever hands a Scout its quarry another way**, "the quarry kept from" fails
at once. Anything new there that asks `stormHides` of two other points gets the game's answer.

## Scripts

| Script | When (s) |
|---|---|
| `quiet` | nothing |
| `cell`, `flower`, `blast` | one, at 90 |
| `mixed` | `blast` 20, `cell` 45, `flower` 140 |

Each happens at the nearest suitable place that is 25 m or more from every Scout. A
script and its quiet twin are the same run up to then. `fallback` is true when no place was
that far off, and it went to the furthest.

`blast` is a control: a Scout is deaf and has no way yet to notice one, so nobody
should. It is there for #4057 and #4058 to change. A falling house is not scripted.

## What is measured

Each tick of each living Scout is one of `tends`, `explores` (walking its rounds), `idles`
(standing on them), `investigates`, `flees` or `flies`. `choices` counts the times it had to
settle where to go next (`withPlant`, `withWalk`: a plant, or any other place, was
there to take) and where to look (`searches`). `nowhere` is a search with no place left.
`fallbacks` is the table taking nothing that was there.

| Deadline (`DEADLINES`) | Limit | Longest seen, 24 towns |
|---|---|---|
| Standing about, not tending | 5 s | 2.9 s |
| At one plant | 12 s | 8.0 s |
| From one place on its rounds to the next | 180 s | 129.9 s |
| Back on its rounds after a disturbance | `settleBy`: by how far off it was | never late |

## Baseline: Directed C, 5 Scouts, all 24 development towns

Least / mean / most by town. No faults, nobody lost, no fallback, never stuck.

| | `quiet` | `mixed` |
|---|---|---|
| Tending | 2.1 / 2.9 / 3.2 % | 1.1 / 2.1 / 2.8 % |
| Exploring | 94.1 / 94.7 / 95.6 % | 63.3 / 69.3 / 77.9 % |
| Idle | 2.2 / 2.4 / 2.7 % | 0.9 / 1.6 / 2.0 % |
| Investigating | 0 | 17.5 / 27.1 / 33.5 % |
| Places visited, plants among them | 65.2, 7.7 | 40.3, 6.7 |
| Choices of where to go, with a plant to take | 65.2, 59.0 | 48.3, 42.8 |

| Disturbance (`mixed`) | Drew, of 5 | Back on their rounds after |
|---|---|---|
| Blast | 0 | nobody left them |
| Cell | 1 / 3.1 / 5 | 10 / 42 / 45 s |
| Torn plant | 5 | 22 / 56 / 111 s |

**What this says to whoever tunes next.** A quiet colony is alive but restless: it walks
nearly all the time, tends 3% of it and stands still for about a second at a stretch.
There is little quiet for a small gesture to be seen in (#4061), and "meaningful activity
in quiet periods" (section 7, axis 4) starts from there. A torn plant draws the whole town at
once from any distance: that is a shared cue, and no evidence of one Scout following
another (#4063).

## Watching it

`watch.ts` builds the page into `test-results/colony-page` with its local server stepping
this colony, opens it at `--at` seconds with `?shotcam=` on Scout `--on` (or `--camera`, as
`npm run shot`), and writes the pictures to `test-results/colony`. `--built` skips the build
after the first time. It then holds the page's Scouts against the run without a screen: where
they are to a centimetre, and what they are about. A browser's sines differ from Node's
in the last digit, so the page cannot match a digest. The pictures show Invid: do not post them.

## Known gaps

- Scouts only. A Soldier or any other caste in the roster is a fault for now.
- The disturbances are put into the run between two ticks, as the runner's `kills` are. A
  plant torn this way has no `flowers.torn` event on the step; what it does after is the game's.
- `../protocol.manifest.json` is v1's and is not touched. All 24 of its development layouts
  have moved since, so v1's results cannot be replayed on today's towns. Only development
  towns are opened here.
- `towns.json` is not checked in CI, so a change to the town turns nobody's PR red.
