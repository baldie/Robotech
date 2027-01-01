# Invid colony v2: playable comparison and research handoff (#4070)

Research handoff and playable comparison index for the second Earth Invid study
([`colony-v2.md`](colony-v2.md), Decision 0021). Sits beside the v1 swarm index in
[`README.md`](README.md); v1 protocol, links and results (`final.md`, `final.results.json`,
`playtest.md`, `frozen/first.*`) remain intact and immutable.

**No learned artifact qualified, and no default changed.** Earth continues to ship **Directed C**
by default with zero extra colony sensing work. The opt-in colony mode remains explicitly labeled as
the **hand-set reference** (`CURIOUS_REFERENCE`, `id: 'v2-reference'`, `learned: false`). Protected
`final` and `reserve` splits remain sealed. Any future default change is a separate decision; this
handoff closes #4070 without asking the owner to choose tuning constants or unblock routine work.

## Mode labels, precedence and fallback

| Mode | How to reach it | Label / Artifact | What runs |
|---|---|---|---|
| **Default (shipped Earth)** | Default, or Options → Experimental → **Invid colony** → *Today's Invid* | **Directed C** (`SWARM_TABLE`, hand-made `reference`, `learned: false`) | Pre-v2 Earth Scouts with live Soldier orders; zero colony ledger, sensing, attention or expression work |
| **Opt-in colony comparison** | Options → Experimental → **Invid colony** → *They notice things (hand-set)*, or `?colony=reference` | **Hand-set v2 reference** (`CURIOUS_REFERENCE`, `id: 'v2-reference'`, `learned: false`) | Directed C plus authoritative 60 Hz world evidence, bounded focus/familiarity, Scout curiosity choice, read-only expression and sparse reaction audio cues |
| **v1 swarm comparison** | `?swarm=current\|a\|b\|c` ([`playtest.md`](playtest.md)) | **Directed C** / v1 arms (`SWARM_TABLE`, `learned: false`) | Preserved unchanged; overrides `?colony=` and any stored menu pick |
| **Shared multiplayer world** | Any hosted/joined world (`worldCitySearch`) | **Directed C** | Built from seed alone; colony trial stays solo |

**Fallback rules (`src/core/earth/colonyOption.ts`):** any unknown or malformed `?colony=` value,
stale/corrupt stored Experimental pick (`localStorage`), invalid or out-of-range `CuriousTable`, or
override by a valid `?swarm=` word falls back silently and completely to Directed C with zero
colony state attached.

## Version hashes and drift status

Checked on the current repo against the frozen study lock (`v2/scorecard.locked.json`, locked at
`729f5aeb` on Node `v22.24.0`):

| Item | Value / SHA-256 | Status vs lock |
|---|---|---|
| Protocol version & hash | v4 · `e05a0a50c954bb39` | Match |
| Lock manifest (`v2/scorecard.locked.json`) | `cb5e6d91a08f3a04` (`artifact: null`) | Protected splits sealed (`ready: false`) |
| Directed C table (`SWARM_TABLE` / `REFERENCE`, `learned: false`) | `5d5819b7d586fe8df186938616352e49183c114ad5a4bd2fe83e4b1e9860cd8a` | Match (`directed` pin) |
| Hand-set colony table (`CURIOUS_REFERENCE`, `v2-reference`, `learned: false`) | `9157718f587c56e62300191c6f92cc471f03fea0d505217275763082a43e383b` | Hand-set only (no learned table) |
| Combined hand-set pin (`[HANDSET.table, HANDSET.curious]`) | `0079472c3e3001f7fb07f6f857c25a64e3dcc72d92537d81adaf9797767caa33` | Match (`reference` pin) |
| Evaluation tools (`v2/{trial,scorecard}.*.ts`) | `f28043d058800380d41178ad08253882be6459b6b0f3930e03fdf125710b3d73` | Match (`tools` pin) |
| Split scripts (30 frozen script hashes) | `v2/scorecard.locked.json#scripts` | All 30 match |
| Game code (`game` pin) | Drifted from `e905d7d2338a…` | **Drifted** (concurrent Earth changes landed after `729f5aeb`, e.g. #4333, #4337, #4340, #4345) |
| Runtime (`node` pin) | Lock `v22.24.0` (`d304c5a7edf4…`) | **Drifted** wherever run on another Node minor |
| Development town geometry (`v2/towns.json`, `fa6c2bf6`) | `0 / 24` match `towns.json` or lock `earlier` | **Drifted** due to concurrent Earth layout changes; any future protected run requires a fresh lock |

## Playable comparison

Put any link below after the game's address (`http://localhost:5173/` or the deployed URL). Add
`&death=off` to any play link if you want to watch without dying. Try more than one `--town`
(`cityseed=5`, `cityseed=11`, `cityseed=17`) on blind pairs so the hidden sides swap places.

### 1. Blind-coded A/B five-minute spectator runs (no player)

Each pair uses the exact same town, start poses and script with nobody in the town (`18,000` ticks
= 5 min). One side is **Directed C** and the other is **hand-set `?colony=reference`**; neither the
URL, panel label nor screen reveals which. Watch `x` then `y` from the start with sound off, take
notes with the checklist below, then reveal with `npx tsx tools/invid/swarm/colony.play.ts --key --town 5`.

| Pair | What happens | Expected character | Links (town 5) |
|---|---|---|---|
| **Blasts in sight (`seen`)** | Mine blasts in plain view of one Scout at 20, 80, 140 and 200 s (`colony.seen.ts`) | **Successes + sparse spread:** witness startles/glances and settles; spread is rare | `?biome=earth&intro=0&cityseed=5&scout=off&invidpose=replay:blind:seen:x&poseview=street`<br>`?biome=earth&intro=0&cityseed=5&scout=off&invidpose=replay:blind:seen:y&poseview=street` |
| **Random disturbances (`mixed`)** | Random-spot blast (20 s), cell (45 s), torn Flower (140 s) (`v2/disturb.ts`) | **Mostly quiet / occluded misses:** walls hide most blasts; cell and plant draw via older paths | `?biome=earth&intro=0&cityseed=5&scout=off&invidpose=replay:blind:mixed:x&poseview=street`<br>`?biome=earth&intro=0&cityseed=5&scout=off&invidpose=replay:blind:mixed:y&poseview=street` |
| **Quiet control (`quiet`)** | Five minutes with no disturbances at all | **Quiet baseline:** routine tending and rounds; no false alarms on either side | `?biome=earth&intro=0&cityseed=5&scout=off&invidpose=replay:blind:quiet:x&poseview=street`<br>`?biome=earth&intro=0&cityseed=5&scout=off&invidpose=replay:blind:quiet:y&poseview=street` |

Short blind pairs (8–25 s) are also available for quick side-by-side checks: `blast` (25 s, mine in
plain view), `fall` (8 s, ally brought down before two facing and one turned away), `order` (8 s,
Soldier calls, sends Scouts and falls) and `cell` (25 s, older-path control): replace `seen` with
`blast`, `fall`, `order` or `cell`, or run `npx tsx tools/invid/swarm/colony.play.ts --links --town 5`.

### 2. Short play links (Directed C vs opt-in `?colony=reference`)

Each row starts from the exact same playable Earth state on `cityseed=5` (change `:5` for 1–15
Scouts). Open the Directed C link first, then the `?colony=reference` link. Every scene includes a
quiet or failed action to try beside the trigger.

| Cue | What to do (and quiet / failed check) | Directed C (default) | Hand-set colony (`?colony=reference`) |
|---|---|---|---|
| **Glass** | In the open, over 70 m from the Scouts: too far for them to see you, and all of them in your view. Already aimed at a window they stand looking about by. Stay put and click Fire within a minute, when you are ready: under the colony they turn to the glass, and those close to it then draw back; none comes for you. *Quiet check:* fire into open sky, or not at all: no reaction. | `?biome=earth&intro=0&cityseed=5&shotcolony=glass:5` | `?biome=earth&intro=0&cityseed=5&shotcolony=glass:5&colony=reference` |
| **Near-impact** | The same with a bare wall (no glass). Stay put and click Fire within a minute to land a wall strike (`hand:strike`): they look to the mark, or draw back from it. *Quiet check:* shoot over the roofline into empty sky: no impact, no reaction. | `?biome=earth&intro=0&cityseed=5&shotcolony=impact:5` | `?biome=earth&intro=0&cityseed=5&shotcolony=impact:5&colony=reference` |
| **Blast** | Main street, safe distance behind Scouts; an armed mine ahead blows at 1.2 s (facing Scouts react; back-turned Scouts stay deaf/quiet). You also hold a spare mine (`E` hold to plant). | `?biome=earth&intro=0&cityseed=5&shotcolony=blast:5` | `?biome=earth&intro=0&cityseed=5&shotcolony=blast:5&colony=reference` |
| **Trail** | On the Cyclone on dry sand, its tank dry, already rolling north. Keep off the keys, look back over your right shoulder: Scouts come in off the sand, and under the colony they pull up at the dust you left, then carry on; nobody follows the bike. *Failed check:* brake to a stop (`S`): they see you, and go for you instead of the dust. | `?biome=earth&intro=0&cityseed=5&shotcolony=trail:5` | `?biome=earth&intro=0&cityseed=5&shotcolony=trail:5&colony=reference` |
| **Soldier loss** | Soldier 24 m down the street with 5 Scouts (`?bigger=waves`). Four blaster shots fell the Soldier; watch the `lost` pause, look-around and return to own senses. (Also `?shotswarm=soldier:5`.) | `?biome=earth&intro=0&cityseed=5&bigger=waves&shotcolony=soldier:5` | `?biome=earth&intro=0&cityseed=5&bigger=waves&shotcolony=soldier:5&colony=reference` |
| **Decoy** | Three Protoculture canisters on belt. Hold `E` to throw one down the street and slip away the other way — older pulse draws Scouts on both sides with no double-counting. (Also `?shotswarm=lure:5`.) | `?biome=earth&intro=0&cityseed=5&shotcolony=decoy:5` | `?biome=earth&intro=0&cityseed=5&shotcolony=decoy:5&colony=reference` |

What is staged, so that each pair compares the cue and nothing else (`src/core/earth/colonyPose.ts`):

- **Glass, near-impact:** the Scouts stand looking about them for a minute, as at the end of a round,
  then go on their rounds and may find you. There are no rooftop birds: a shot sends them up, and the
  Scouts look at those too. Only distance hides you (they see 70 m, and feel a shot at 30 m): walk nearer
  and they will see you.
- **Trail:** the tank is dry because a running engine is felt for 260 m and the older path answers
  that first. A bike ridden up under power is chased in both modes, and never shows curiosity.
- Held by [`v2/verify.test.ts`](v2/verify.test.ts): fired at once, at 2 s and at 15 s, nobody is alerted
  for 8 s after, the Scouts react under the colony, and not at all under Directed C. Glass, near-impact
  and blast also check the player's own camera: every Scout is in the picture, with no wall, car, crate or
  post before more than a corner of it, for all of its reaction.

### 3. Observation checklist (for spectator runs and play links)

1. **What changed:** did any Invid break from routine tending or rounds, and did the reaction match the cue (not an unseen player)?
2. **Where it began:** which Invid reacted first, and from what local cue (direct sight/flash/impact/dust vs older pulse or Soldier order)?
3. **Whether it spread:** did nearby Scouts glance after seeing the first witness, or carry on (and was it sight of a neighbor rather than a shared cue or order)?
4. **How it settled:** once the cue faded, did focus expire cleanly back to routine rounds and tending with no stuck loops or repeated restarts?

## v2 index (files beside `README.md`)

| Area | Files | What it holds |
|---|---|---|
| **Spec** | [`colony-v2.md`](colony-v2.md) | Immutable v2 implementation specification (§§1–10) |
| **World evidence** | [`colony.md`](colony.md), `src/core/earth/colony/{evidence,ledger,producers,weapons,glass,bangs,aftermath,trails,life,senses,project}.ts` | Authoritative 60 Hz event ledger, caps (64 waiting / 16 patches), per-caste sensing contracts and occlusion |
| **Attention & choice** | [`colony.curiosity.md`](colony.curiosity.md), `src/core/earth/colony/{attention,curiosity,attend,company,expression}.ts` | Bounded focus + 4-slot familiarity, 6-weight Scout curiosity choice, visual pose noticing (`company`), read-only expression |
| **Expression & viewer** | [`../../../src/render/invidPoses/README.md`](../../../src/render/invidPoses/README.md), `src/render/invidPoses/{blind,colonyReplay,curiousReplay}.ts`, [`colony.signals.md`](colony.signals.md) | Poses, 5-minute blind spectator replays, short blind clips and real curiosity replays |
| **Reaction audio** | [`colony.sounds.md`](colony.sounds.md), `src/core/earth/colony/cues.ts`, `src/core/audio/invidReactions.ts` | Sparse nonverbal transition cues through existing audio budgets |
| **Cue trace** | [`colony.trace.md`](colony.trace.md), `colony.trace.{ts,cases.ts,cli.ts}` | Bounded diagnostic trace and 7 replayable verification cases (`hidden-shot`, `late-blast`, `vanishing-bike`, `empty-trigger`, `decoy`, `loss`, `recovery`) |
| **Opt-in setting & play links** | [`colony.mode.md`](colony.mode.md), `src/core/earth/{colonyOption,colony.experiment,colonyPose}.ts`, `colony.{arms,play,seen}.ts` | Experimental menu switch, precedence/fallback, 11 tool ablation arms, blind links and 6 short play starts |
| **Unobserved 5-min colony** | [`v2/colony.md`](v2/colony.md), `v2/{unobserved,disturb,colony.scene,colony,towns,watch}.ts` | Player-free 5-minute Earth simulation, placeholder-invariance checks and town fingerprints |
| **Scorecard & trials** | [`v2/scorecard.md`](v2/scorecard.md), [`v2/trial.md`](v2/trial.md), `v2/scorecard.*`, `v2/trial.*`, `v2/scorecard.locked.json` | Five 0–1 axes, two-sided difficulty guardrails, 2×2 social × orders crossing, chains of 3 and frozen split manifest |
| **Pilot** | [`v2/pilot.md`](v2/pilot.md), [`v2/pilot.first.md`](v2/pilot.first.md) | Parameter sensitivity, headroom gates and lock (#4297; first pilot #4067 rejected) |
| **Search & validation** | [`../../colony-search/README.md`](../../colony-search/README.md), `../../colony-search/*` | 2-start evolutionary search (4,370 runs) and 8-town validation (#4068): challenger `f14117` rejected, nothing exported |
| **Evaluation & diagnosis** | [`v2/final.md`](v2/final.md), `v2/final.{ts,report.ts,results.json}` | Frozen readiness gate, 8-town development diagnosis (2,776 primary runs), 24-town chains, 20/50 stress probes and script rehearsal (#4069) |
| **Runtime benchmark** | [`colony.bench.md`](colony.bench.md), `colony.bench.*` | Desktop and 4.6× slowed Chromium timings, memory, JSON wire bytes and recovery after flood (#4066) |
| **Handoff verification** | [`v2/verify.test.ts`](v2/verify.test.ts) | Automated opt-in verification: eligibility, drift, options, fallback, differential replay, budget and all playable links (#4070) |

## Results summary (successes, quiet cases and failures)

Full tables and per-town intervals are in [`v2/final.md`](v2/final.md) (#4069) and
[`../../colony-search/README.md`](../../colony-search/README.md) (#4068).

- **Learning (`negative`, `learned: false`):** `#4068` searched 54 vectors across 2 independent
  starts and advanced `f14117` to validation, where it was **rejected** by the locked rule (`11`
  `bait-engine` leak faults from a `pulsesIn` checker omission fixed afterwards in #4069, and
  `contact` 95% CI `[-0.021, +0.083]` outside the `±0.05` guardrail band). Nothing was exported.
- **Hand-set v2 vs Directed C (`inconclusive` on 8 development towns):** composite `+0.5373`
  (`[+0.4887, +0.5860]`, `0.2598 → 0.7972`) with no axis loss, **0 false alarms** across all 80
  quiet/hidden control runs, and **0** stray senses or dropped ledger entries; however `escaped`
  95% CI `[-0.0114, +0.0531]` crosses `+0.05` by `0.0031` (driven solely by `passing-smoke`),
  keeping the overall verdict `inconclusive`.
- **Causal social propagation (`positive`, glance-only):** independently crossing social × orders
  shows a clean visual pose-noticing gain (`social` `+0.4375`, `[+0.3407, +0.5343]`; identical with
  orders muted under `interplay`; `0.000` broken-link notice leaks; `200 ms` median chain lag).
  However, downstream Scouts only **glance** (`came = 0.000` everywhere), propagation is flat with
  crowd size (`slope = 0.0000`), and 4 of 24 three-Scout chains showed movement-only hidden-link
  divergence via shared plant/body booking.
- **Quiet and failed examples (do not hide):**
  - *Occluded town blasts (`mixed`):* in 6 of 8 development towns with 5 Scouts (and 2 of 2 with 16),
    random blasts behind buildings produced zero new colony senses — a quiet street behaves like
    Directed C.
  - *Declined inspection (`reach`):* `development-02/reach/open/n5l0` (`48a330adbce4…`) and
    `development-03/reach/open/n1l0` (`d4174a49c440…`) score `~0.50` (`arrived = 0`) because
    hand-set `stretch = 0.3` declines to walk to reachable patches beyond ~25 m.
  - *Stalled relay (`relay`):* `development-01/relay/linked/n5l0` (`6d55d1b84b3d…`) caps at `0.500`
    (`soon = 1, came = 0`) and `development-10/relay/linked/n3l0` stops after the first link.
  - *Player guardrail shift (`passing`):* `development-01/passing/play/n5l1` (`f21b3d041c5b…`)
    triples damage severity vs Directed C (`0.33 → 1.00`); `development-02/passing/play/n5l1`
    (`1944e4105cf7…`) flips escape `1 → 0`.

## Deployment budget and limitations

- **Production wave cap:** unchanged at `BUNCH_MOST = 16` (`invidCount` max 16); 20 and 50 Scouts
  remain offline-only stress probes.
- **When off (default Earth):** zero colony ledger, sensing, attention or expression work runs;
  `37 KB` (`13 KB` gzipped) of colony code ships in the bundle.
- **Desktop runtime (`colony.bench.md`, 16 units):** under the `<1 ms` p95 additional simulation
  budget in `quiet` (`+0.058 ms`), `player` (`+0.089 ms`) and `blasts` (`+0.26 ms`), with bounded
  caps (64 waiting / 16 patches / 4 familiarity slots) and clean post-flood recovery (`26` ticks
  senses, `121` ticks minds). Client wire delta is `≤ 0.3 KB` in `blasts` (`1.6 KB` in `flood`),
  carrying `Scout.shows` only and never `colony`, `senses` or `attention`.
- **Over-budget / unmeasured gaps:**
  - Synthetic 96-event `flood` exceeds `1 ms` p95 (`2.69 ms` at 16 units, `1.06 ms` at 10).
  - Emulated 4.6× slowed Chromium exceeds `1 ms` in `blasts` (`2.55 ms`) and `flood` (`7.37 ms`).
  - **Physical phone hardware is unmeasured** (`colony.bench.md` §"What is not measured").
  - **Audio gaps:** reaction sounds reuse existing budgets and remain optional (`colony.sounds.md`
    lists remaining missing nonverbal clips).
  - **Before any future lock:** exempt pre-handover `t <= 5000 ms` `told` events in
    `v2/scorecard.reduce.ts`, stage/suppress the second mine (`mine:693:0`) in `reserve`'s
    `leader-second-call`, consider ≥10 validation towns for `±0.05` guardrail width, and re-lock on
    a clean commit (`v2/final.md` §12).

## Exact replay and verification commands

From a clean checkout (`npm ci`):

```
# 1. Automated handoff verification (eligibility, drift, options, fallback, differential replay, play links)
npx vitest run tools/invid/swarm/v2/verify.test.ts src/core/earth/colonyOption.test.ts src/core/net/invidColony.test.ts src/render/invidPoses/colonyReplay.test.ts tools/invid/swarm/colony.arms.test.ts

# 2. Frozen readiness gate and development town drift check
npx tsx tools/invid/swarm/v2/final.ts readiness
npx tsx tools/invid/swarm/v2/towns.ts --check

# 3. Print all spectator links, blind key and 6 short play comparison links
npx tsx tools/invid/swarm/colony.play.ts --links --town 5
npx tsx tools/invid/swarm/colony.play.ts --key --town 5
npx tsx tools/invid/swarm/colony.play.ts --play-links --town 5

# 4. Headless differential replay (player-free 5 min and player-present)
npx tsx tools/invid/swarm/colony.play.ts --case development-01/seen/n5 --arms directed,reference,social-muted --twice
npx tsx tools/invid/swarm/runner.ts --scenario ride --town 5 --rng 1 --scouts 5 --soldiers 1 --colony reference --twice

# 5. Seven diagnostic cue traces (glass, blast, dust trail, dry fire, decoy, Soldier loss, recovery)
npx tsx tools/invid/swarm/colony.trace.cli.ts --id all@5

# 6. Representative diagnosis replays (successes and contradictions)
npx tsx tools/invid/swarm/v2/trial.ts --case development-01/relay/linked/n5l0 --arm candidate
npx tsx tools/invid/swarm/v2/trial.ts --case development-01/relay/linked/n5l0 --arm socialMuted
npx tsx tools/invid/swarm/v2/trial.ts --case development-02/reach/open/n5l0 --arm reference
npx tsx tools/invid/swarm/v2/trial.ts --case development-01/passing/play/n5l1 --arm directed
npx tsx tools/invid/swarm/v2/trial.ts --case development-01/passing/play/n5l1 --arm reference

# 7. Runtime benchmark (one quick cell, or full desktop suite)
npm run colony:bench -- --scenes blasts --sizes 16 --repeats 1
```
