# Searching for a Scout's weights

A small seeded evolution (#3506) over the six numbers of `Instincts`
(`src/core/earth/instincts.ts`). One vector is a whole population's: every Scout in
an encounter has the same one. Offline, on the CPU, with no service and no model.
Training a neural mind is another thing, and keeps its own CUDA workflow.

`protocol.md` says how a vector is scored and what the budget is. `toy` proves the
search and says nothing about Invid; `earth` (`earth.ts`, #3512) plays the real game.
`first.md` has the first search on it, and what came of it.

```
npx tsx tools/invid/swarm/optimize.cli.ts smoke --dir test-results/swarm/smoke
npx tsx tools/invid/swarm/optimize.cli.ts search --after test-results/swarm/smoke --dir test-results/swarm/first
npx tsx tools/invid/swarm/optimize.cli.ts resume --dir test-results/swarm/first
npx tsx tools/invid/swarm/optimize.cli.ts export --dir test-results/swarm/first --out candidate.json
```

| Command | What it does |
|---|---|
| `smoke` | 2 generations of 4 vectors in one town each, 240 encounters. Prints the measured rate and what the plan would take by it. `--evaluator`, `--seed`, `--generations`, `--vectors` |
| `search` | The plan. It wants a finished smoke run of the same code and evaluator, and prints the estimate first. `--generations --vectors --towns --encounters --minutes --workers --seed` make it smaller; past the frozen ceilings of #3499 (one worker, one hour) it refuses |
| `resume` | Goes on after a stop, a failure or a kill. A search at the end of its budget stays as it is |
| `export` | Writes one vector as the table `readInstincts` reads, and prints its SHA-256 (the `artifact` for `seedsOf`), score, lineage and origin. `--place 2` or `3` for the next best |

Ctrl-C finishes the job in hand, saves and stops. A second one ends it at once, and
`resume` plays the lost job again. Use one process for a directory.

## How it searches

- Generation 0 is the hand-made reference, mutations of it, and vectors from anywhere
  in the ranges. After that: the reference, the 2 best others as they are, and
  mutations of the best 3. About half the weights move, by less each generation, and
  turn back at the ends of `RANGES`.
- Weights are whole ten-thousandths. A vector tried before is drawn again.
- All vectors of a generation play the same development cases, beside what ships. The
  next generation has other towns, so **scores compare within a generation only**.
  That is why the best are played again, and why a candidate comes from the last
  whole generation, and only if it beat the reference there.
- `rank` in `protocol.judge.ts` settles ties. Validation and final towns are never
  asked for.

## Budget

An encounter counts when it is asked for, those of what ships and those that failed
included. A generation that the encounters left cannot finish is not begun. So the
frozen 3,456 pay for **5 whole generations** of 8 vectors (648 each: 8 vectors and
what ships, 72 cases), not 6.

Time counts over all resumes. No job is begun that would pass the limit if it took as
long as the longest yet, and one still out when time is up is given up. An evaluator
that keeps the thread busy cannot be interrupted: play in a worker thread if that
matters.

## The evaluator

`Evaluator` in `optimize.ts`; `optimize.toy.ts` is the smallest there is. To add one,
put it in `EVALUATORS` in `optimize.cli.ts`.

- `id`: name and version. Change it when what it plays changes.
- `ineligible(cases)`: the sites (`siteOf`) whose town lacks the ground, judged by the
  town alone, before any arm runs.
- `play(job)`: one `Encounter` for each of `job.cases`, played as `job.arm`, with
  `job.table.weights` for every Scout and `job.weights` as the encounter's `weights`.
  The same job must always give the same encounters, whatever ran before or beside
  it. Each is to be played twice for `digest` and `again`; the budget counts that as
  one encounter, the clock as both.

A batch that throws, times out, lacks a case or has one too many is thrown away and
stops the search; `resume` asks again. A whole batch with a leak, an illegal act or a
replay that went another way is kept, and its vector gets no score: it is never kept
as an elite nor bred from.

## The Earth evaluator

One encounter, both plays, took 5.4 s of a cloud core over the first searches, those proved
counted in; played ones alone 8.6 s with three processes going. So a smoke run as it stands
(240 encounters) runs into its own 10 minutes: ask for `--generations 1 --vectors 2`, or
raise the limit. How it does not play the same run twice is in `first.md`.

## What it leaves

`checkpoint.json` has the config, the hashes of code, protocol, manifest, cases and
weights, the random stream's place, every generation's vectors with lineage and
scores, and the jobs done. It is replaced whole after each job. `raw/` has the
encounters. Both must be git-ignored or outside the repo. `resume` refuses a
checkpoint that is damaged, or whose code, Node version, schema, weights, towns or
evaluator is another. "Code" is `src`, `tools/invid` and the lockfile as on disk, so
finish a search before you edit them.
