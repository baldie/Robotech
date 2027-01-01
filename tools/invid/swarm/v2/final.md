# The colony v2 evaluation: development-only diagnosis (#4069)

**Protected splits stay sealed.** By the frozen readiness rules ([`../colony-v2.md`](../colony-v2.md) §§6–10, [`scorecard.md`](scorecard.md)), no `final` or `reserve` town was opened or played: [`../../colony-search/README.md`](../../colony-search/README.md) (#4068) rejected its one challenger (`f14117`) in validation and exported no learned table, leaving `scorecard.locked.json` (`cb5e6d91a08f3a04`) with `artifact: null`.

**Verdict (2027-01-01, development-only diagnosis; no promotion):**
- **Learning:** **none** (`learned: false`). No learned candidate qualified; the reference is the hand-set `v2-reference`.
- **Overall / hand-set vs Directed C (development, 8 towns):** **inconclusive** (`better: false`, `proposes: false`). Hand-set v2 gains `+0.5373` (`+0.4887` to `+0.5860`) on the composite with no axis loss, but `escaped` 95% CI (`-0.0114` to `+0.0531`) extends `0.0031` past the `+0.05` two-sided guardrail band on 8 towns.
- **Causal social propagation (`relay`):** **positive** (`social: true`, `+0.4375`, `+0.3407` to `+0.5343`, `0.000` broken-link leak in scorecard cells; identical with orders muted under `interplay`). However, downstream Scouts only **glance** (`came = 0.000` everywhere), never walk to the patch, and 4 of 24 three-Scout chains still showed movement leaks past a hidden link via shared plant/body booking.
- **Earth Directed C stays the default unchanged.** `?colony=reference` stays opt-in. v1 protocol and results (`../final.md`, `../final.results.json`) are untouched.

```
npx tsx tools/invid/swarm/v2/final.ts readiness
npx tsx tools/invid/swarm/v2/final.ts run --split final          # refuses while unready
npx tsx tools/invid/swarm/v2/final.ts diagnose --dir test-results/colony-eval --workers 4 --out tools/invid/swarm/v2/final.results.json
npx tsx tools/invid/swarm/v2/final.ts report --dir test-results/colony-eval --out tools/invid/swarm/v2/final.results.json
npx vitest run tools/invid/swarm/v2/final.test.ts tools/invid/swarm/scenarios.test.ts
```

## 1. Frozen readiness gate (why protected splits remain sealed)

`readinessOf` (`final.report.ts`) refuses to open `final` or `reserve` towns until every frozen precondition passes. On `112249286` (Node `v22.17.0`, protocol `e05a0a50c954bb39`, lock `cb5e6d91a08f3a04`), four gates keep protected splits sealed:

1. **No picked artifact (`manifest: no table is picked`).** `scorecard.locked.json` has `artifact: null`; `seedsOf('final', ...)` and `seedsOf('reserve', ...)` throw.
2. **Validation rejected (`validation: overall verdict is rejected, better=false, learned=false`).** In `#4068`, challenger `f141174e904f` hit 11 `leak` hard failures on `bait-engine` (identical across Directed, hand-set, and challenger). Even setting aside that checker mistake, `f14117`'s validation `contact` 95% CI was `[-0.021, +0.083]`, outside the `±0.05` band (`inconclusive`). Nothing was reopened, rescored, or tuned after inspecting those outcomes.
3. **Code pin drifted (`lock pin drifted: game`).** Concurrent Earth changes landed on `main` after lock commit `729f5aeb` (and `tools/invid/swarm/scenarios.events.ts` was mended for abandoned running Cyclones; see §7).
4. **Runtime pin drifted (`lock pin drifted: node`).** Locked on Node `v22.24.0`, evaluated here on `v22.17.0`.

## 2. Eligibility, missingness, and integrity (development cohort)

Matched 8-town development cohort (`development-01` through `development-08`), all 10 kinds, all prescribed primary production counts (`1, 3, 5, 10, 16`), across all 6 arms (`directed`, `reference`, `candidate` [= hand-set `v2-reference`], `socialMuted`, `orderMuted`, `bothMuted`) plus 40 `replacement` runs (`n5l1` on `notice` and `reach`):

| Metric | Count / Value |
|---|---|
| Planned primary cases per arm | 456 (8 towns × 57 cases) |
| Eligible primary cases per arm | 456 (0 ineligible sites) |
| Total primary encounters played | 2,776 (6 × 456 + 40 replacement) |
| Missing / broken / timeout encounters | 0 / 0 / 0 |
| Audited double-runs (alternate placeholder) | 177 (6.4%, bar ≥ 3.125%) |
| Audit digest mismatches | 0 |
| Deterministic parity faults (`parity()`) | 0 |
| `reference` vs `candidate` bit-for-bit identity | 456 / 456 identical digests |
| Hard failures on `directed`, `reference`, `candidate`, `socialMuted` | 0 |
| Hard failures on `orderMuted` / `bothMuted` | 8,186 (`told` events at `t <= 5000 ms` during `directed` handover; **0** after `5000 ms` — see §4) |

## 3. Contrasts: town-level 95% intervals and effect sizes

All intervals use `rangeOf` (wider of paired-t and 4,000 fixed-seed town-cluster bootstrap over 8 towns). `dz` is paired standardized effect (`mean / sd`).

| Contrast | Arms | Outcome | Cause? | Control | Treatment | Delta [95% CI] | Town SD | `dz` | Worst / Best Town |
|---|---|---|---|---|---|---|---|---|---|
| `overall` | `directed` → `candidate` | **inconclusive** (`escaped`) | no | 0.2598 | 0.7972 | +0.5373 [+0.4887, +0.5860] | 0.0582 | 9.235 | dev-04 (+0.4500) / dev-08 (+0.5999) |
| `handset` | `directed` → `reference` | **inconclusive** (`escaped`) | no | 0.2598 | 0.7972 | +0.5373 [+0.4887, +0.5860] | 0.0582 | 9.235 | dev-04 (+0.4500) / dev-08 (+0.5999) |
| `learning` | `reference` → `candidate` | **negative** (`no gain`) | yes | 0.7972 | 0.7972 | 0.0000 [0.0000, 0.0000] | 0.0000 | — | 0.0000 / 0.0000 |
| `social` | `socialMuted` → `candidate` (`relay`) | **positive** | yes | 0.0000 | 0.4375 | +0.4375 [+0.3407, +0.5343] | 0.1157 | 3.780 | dev-04 (+0.2500) / dev-08 (+0.5000) |
| `orders` | `orderMuted` → `candidate` (excl. `leaderless`) | **inconclusive** (pre-handover `told` fault) | yes | 0.7972 | 0.7972 | 0.0000 [0.0000, 0.0000] | 0.0000 | — | 0.0000 / 0.0000 |
| `interplay` | `bothMuted` → `orderMuted` (`relay`) | **positive** | yes | 0.0000 | 0.4375 | +0.4375 [+0.3407, +0.5343] | 0.1157 | 3.780 | dev-04 (+0.2500) / dev-08 (+0.5000) |
| `replacement` | `candidate` `n5l0` → `n5l1` (`notice`, `reach`) | **described** | no | 0.8748 | 0.8744 | -0.0004 [-0.0012, +0.0004] | 0.0009 | -0.448 | dev-07 (-0.0026) / dev-01 (+0.0001) |

### Axis breakdown (`directed` → `candidate` / `reference`)

| Axis | Directed | Hand-set v2 | Delta [95% CI] | Town SD | `dz` | Worst / Best Town |
|---|---|---|---|---|---|---|
| `responsive` (`notice`) | 0.0000 | 1.0000 | +1.0000 [+1.0000, +1.0000] | 0.0000 | — | +1.0000 / +1.0000 |
| `collective` (`relay`) | 0.0000 | 0.4375 | +0.4375 [+0.3407, +0.5343] | 0.1157 | 3.780 | dev-04 (+0.2500) / dev-08 (+0.5000) |
| `adaptive` (`falseAlarm`, `leaderless`) | 0.5000 | 1.0000 | +0.5000 [+0.5000, +0.5000] | 0.0000 | — | +0.5000 / +0.5000 |
| `plausible` (`watch`) | 0.7991 | 0.7991 | 0.0000 [0.0000, 0.0000] | 0.0000 | — | 0.0000 / 0.0000 |
| `competent` (`reach`) | 0.0000 | 0.7492 | +0.7492 [+0.5263, +0.9721] | 0.2666 | 2.810 | dev-02 (+0.4996) / dev-08 (+0.9997) |

## 4. Crossing social and command inputs independently (2×2 factorial)

Every cell below is the exact same 8 development towns, 456 cases per arm, with bodies, bookings, and spacing held constant:

| Arm | Social | Orders | Composite | Resp | Coll | Adap | Plaus | Comp | Choices | `bySight` | `told` | Commanded / Flank | Common cause | Own senses | Unproven social | Player |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `directed` | on | on | 0.2598 | 0.000 | 0.000 | 0.500 | 0.799 | 0.000 | 0 | 0 | 8,957 | 6 / 2,454 | 62 | 1 | 0 | 22 |
| `reference` | on | on | 0.7972 | 1.000 | 0.438 | 1.000 | 0.799 | 0.749 | 1,331 | 288 | 8,999 | 9 / 2,470 | 415 | 163 | 88 | 27 |
| `candidate` | on | on | 0.7972 | 1.000 | 0.438 | 1.000 | 0.799 | 0.749 | 1,331 | 288 | 8,999 | 9 / 2,470 | 415 | 163 | 88 | 27 |
| `socialMuted` | **off** | on | 0.7092 | 1.000 | 0.000 | 1.000 | 0.797 | 0.749 | 1,069 | 0 | 8,938 | 7 / 2,434 | 416 | 163 | 0 | 22 |
| `orderMuted` | on | **off** | 0.6972 | 1.000 | 0.438 | 0.500 | 0.799 | 0.749 | 1,299 | 288 | 3,892* | 13 / 573* | 394 | 153 | 88 | 40 |
| `bothMuted` | **off** | **off** | 0.6092 | 1.000 | 0.000 | 0.500 | 0.797 | 0.749 | 1,037 | 0 | 3,892* | 13 / 580* | 395 | 159 | 0 | 48 |

\* **Harness finding on `orderMuted` and `bothMuted`:** All `3,892` `told` events in `orderMuted` (and `bothMuted`) occurred at `t <= 5000 ms` — strictly inside the forced `t < HANDOVER` window where `trial.play.ts` runs every arm as `directed` with orders live so all arms share an identical `before` state. **Zero** orders were delivered after `5000 ms` (`t > HANDOVER`), yet `scorecard.reduce.ts` flags any `told` event on `orderMuted` regardless of timestamp, making `orders` structurally `inconclusive` under protocol v4. In addition, `development-03/passing/play/n5l1` and `n16l1` fired `2,981` of those pre-handover `told` events because `stoodBack` reset the Soldier during `t < FIRST - 1`. On the scored kinds excluding `leaderless`, `orderMuted` and `candidate` are identical (`0.7972` vs `0.7972`, delta `0.0000`) because no player is present to trigger Soldier orders; on `leaderless` (excluded by construction from `orders`), muting orders drops `adaptive` from `1.000` to `0.500`; and on player-present runs, muting orders after handover shifts `escaped` from `0.2604` to `0.1354` and `duration` from `0.8772` to `0.9244`.

### Chains of three (24 development towns, 6 runs per chain)

| Size | Towns | Eligible links | Moved by sight | Noticed | Whole chains | Hidden link leaked | Outcomes | Median lag |
|---|---|---|---|---|---|---|---|---|
| 3 Scouts | 24 | 44 / 48 | 40 | 40 | 16 / 24 | **4** | 40 `by sight`, 4 `another way`, 4 `unmoved` | 200 ms |
| 5 Scouts | 24 | 48 / 48 | 40 | 40 | 16 / 24 | 0 | 40 `by sight`, 8 `unmoved` | 200 ms |

## 5. False alarms and control integrity

Across all 80 quiet/hidden control runs per arm (`notice/quiet`, `notice/hidden`, `falseAlarm/quiet`, `watch/quiet`), every arm recorded **0 unfounded noticing spells** (`0 ms`), **0.000** mean unfounded rate across scored cells, **0.000** broken-link leak rate on `relay/broken` (`parts.leaked`), **0.000** muted-relay false propagation (`parts.without`), **0.000** common-cause misattribution (`parts.common`), **0** stray (unstaged) senses, **0** dropped ledger entries, and **0** jam suspects.

The 4 hidden-link leaks in the 3-Scout chain test (`development-04`, `06`, `13`, and one more) are **movement-only** divergences (`2->3 another way` via shared plant booking / body displacement) — none of those third Scouts took notice (`parts.leaked = 0.000`).

## 6. Guardrails (player-present cohorts only; player-free runs excluded)

Two-sided equivalence bands against Directed C: `±0.05` (`±0.10` for `duration`). Harder is as bad as easier (Decision 0021).

| Guardrail | Directed | Hand-set v2 | Delta [95% CI] | Band | Inside band? | Town SD | `dz` |
|---|---|---|---|---|---|---|---|
| `damaged` | 0.2292 | 0.2292 | 0.0000 [0.0000, 0.0000] | ±0.05 | yes | 0.0000 | — |
| `severity` | 0.1528 | 0.1597 | +0.0069 [-0.0095, +0.0234] | ±0.05 | yes | 0.0196 | 0.354 |
| `escaped` | 0.2396 | 0.2604 | +0.0208 [-0.0114, **+0.0531**] | ±0.05 | **no** (`inconclusive`) | 0.0386 | 0.540 |
| `contact` | 0.4375 | 0.4479 | +0.0104 [-0.0142, +0.0351] | ±0.05 | yes | 0.0295 | 0.354 |
| `casualties` | 0.0000 | 0.0000 | 0.0000 [0.0000, 0.0000] | ±0.05 | yes | 0.0000 | — |
| `duration` | 0.8913 | 0.8772 | -0.0141 [-0.0362, +0.0079] | ±0.10 | yes | 0.0264 | -0.536 |

### Per player kind (`directed` vs `candidate` / `reference`)

| Kind | Family | Choices (`dir` / `ref`) | `damaged` Δ | `severity` Δ | `escaped` Δ | `contact` Δ | `casualties` Δ | `duration` Δ |
|---|---|---|---|---|---|---|---|---|
| `encounter` | `encounter-cross` | 0 / 0 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| `getaway` | `getaway-back-street` | 0 / 0 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| `bait` | `bait-cell` | 0 / 0 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| `passing` | `passing-smoke` | 0 / **124** | 0.000 | +0.028 | **+0.083** | +0.042 | 0.000 | -0.057 |

Every guardrail shift comes from `passing` alone: in `encounter`, `getaway`, and `bait`, Scouts spot or feel the player immediately and older direct-alert rules supersede curiosity (`0` choices).

## 7. Size trend and separate over-cap stress probes

### Production counts (`1, 3, 5, 10, 16`)

| Population | `overall` / `handset` Δ [95% CI] | `social` Δ (`relay`) [95% CI] | `orders` Δ [95% CI] | Mean run time (ms) |
|---|---|---|---|---|
| 1 | +0.9167 [+0.8422, +0.9912] | — | 0.0000 | 1,288 |
| 3 | +0.2188 [+0.1704, +0.2671] | +0.4375 [+0.3407, +0.5343] | 0.0000 | 1,839 |
| 5 | +0.5374 [+0.4888, +0.5861] | +0.4375 [+0.3407, +0.5343] | 0.0000 | 3,237 |
| 10 | +0.4375 [+0.3407, +0.5343] | +0.4375 [+0.3407, +0.5343] | 0.0000 | 4,102 |
| 16 | +0.6714 [+0.6106, +0.7321] | +0.4375 [+0.3407, +0.5343] | 0.0000 | 7,052 |
| **Slope per doubling (`log2(n)`)** | **-0.0528** | **0.0000** | **0.0000** | — |

The non-monotonic `overall` size numbers reflect which kinds are staged at each size (`1` has `notice`, `falseAlarm`, `reach`; `3` has only `relay` and `leaderless`; `10` has only `relay`). Within `relay` itself, social propagation does not grow with crowd size (flat `+0.4375` at 3, 5, 10, and 16; slope `0.0000`).

### Separate over-cap stress probes (`20` and `50` Scouts; simulation only, never judged)

Played on `development-01..03` across all five colony arms (`colony.play.ts` `seen` 120 s player-free, and `runner.ts` `ride` 90 s with 1 Soldier). All **60 of 60** runs were eligible with **0 leaks**:

| Scouts | Probe | Arm | Eligible | Leaks | Mean / Max ms | Sensed (`told`) | Choices | `bySight` |
|---|---|---|---|---|---|---|---|---|
| 20 | `seen` (player-free, 120 s) | `directed` | 3 / 3 | 0 | 6,634 / 6,659 | 0 | 0 | 0 |
| 20 | `seen` (player-free, 120 s) | `reference` / `orders-muted` | 3 / 3 | 0 | 6,982 / 8,168 | 827 | 18 | 0 |
| 20 | `seen` (player-free, 120 s) | `social-muted` / `both-muted` | 3 / 3 | 0 | 5,818 / 5,957 | 748 | 17 | 0 |
| 20 | `ride` (player + 1 Soldier, 90 s) | `directed` | 3 / 3 | 0 | 7,729 / 8,310 | 0 | 0 | 0 |
| 20 | `ride` (player + 1 Soldier, 90 s) | `reference` | 3 / 3 | 0 | 7,596 / 8,432 | 453 | 0 | 0 |
| 50 | `seen` (player-free, 120 s) | `directed` | 3 / 3 | 0 | 14,900 / 15,430 | 0 | 0 | 0 |
| 50 | `seen` (player-free, 120 s) | `reference` / `orders-muted` | 3 / 3 | 0 | 15,195 / 15,554 | 1,205 | 27 | 1 |
| 50 | `seen` (player-free, 120 s) | `social-muted` / `both-muted` | 3 / 3 | 0 | 13,294 / 13,397 | 1,125 | 25 | 0 |
| 50 | `ride` (player + 1 Soldier, 90 s) | `directed` | 3 / 3 | 0 | 14,659 / 15,119 | 0 | 0 | 0 |
| 50 | `ride` (player + 1 Soldier, 90 s) | `reference` | 3 / 3 | 0 | 14,556 / 14,990 | 1,455 | 0 | 0 |

Even at 50 Scouts in a player-free town with four blasts in plain view, social glance propagation fired only once (`bySight = 1` across 3 towns); in `ride` with a visible riding player, direct alert superseded curiosity completely (`chose = 0`).

## 8. Checker fix and development-ground rehearsal of protected scripts

1. **Fixed `pulsesIn` in [`../scenarios.events.ts`](../scenarios.events.ts):** Added abandoned running Cyclones (`kit.code.runsLoose`, `#3816`) to `others` (matching `pulsesOf` in `src/core/run.ts`), with unit coverage in [`../scenarios.test.ts`](../scenarios.test.ts). Before this fix, both `validation`'s `bait-engine` and `reserve`'s `bait-two` failed at `1016.667 ms` with `leak` on `development-01`; after the fix, all pass with `0` hard failures. (This does **not** reopen `#4068`'s validation; any future protected run requires a new lock.)
2. **Rehearsed `validation`, `final`, and `reserve` scripts on `development-01..04`** (zero protected towns opened; all 10 kinds, both `directed` and `reference`, sizes `1, 5, 16` on player kinds and `5` on scored kinds):

| Script split | Planned | Staged | Played | Stage faults | Broken | Hard failures | Stray senses |
|---|---|---|---|---|---|---|---|
| `validation` | 216 | 216 | 216 | 0 | 0 | 0 | 0 |
| `final` | 216 | 216 | 216 | 0 | 0 | 0 | 0 |
| `reserve` | 216 | 200 | 200 | 16 (`relay-rise` ground) | 0 | 0 | **24** (`leader-second-call`: `mine:693:0`) |

All `validation` and `final` scripts played cleanly on development ground. `reserve` surfaced a real pre-lock bug: in `leader-second-call`, the second mine detonation (`mine:693:0`) is sensed by nearby Scouts as an unstaged stray (`24` occurrences across `development-01..04`).

## 9. Individual cases contradicting the preferred narrative

| Category | Case | Digest | What contradicts the narrative | Exact replay command |
|---|---|---|---|---|
| `reach` failure | `development-02/reach/open/n5l0` | `48a330adbce4…` | Hand-set v2 scores `0.499` (`arrived=0`, `gaveUp=0.999`): `stretch=0.3` refuses to inspect a reachable patch beyond ~25 m. | `npx tsx tools/invid/swarm/v2/trial.ts --case development-02/reach/open/n5l0 --arm reference` |
| `reach` failure | `development-03/reach/open/n1l0` | `d4174a49c440…` | Same failure at 1 Scout (`score=0.500`, `arrived=0`): lone Scout declines to walk to the patch. | `npx tsx tools/invid/swarm/v2/trial.ts --case development-03/reach/open/n1l0 --arm reference` |
| Collective stall | `development-01/relay/linked/n5l0` | `6d55d1b84b3d…` | Capped at `0.500` (`soon=1`, `came=0`): Scouts 2 and 3 glance (`2 glance`, `3 glance`, then `carry on`) and never walk to the patch. | `npx tsx tools/invid/swarm/v2/trial.ts --case development-01/relay/linked/n5l0 --arm reference` |
| Guardrail shift | `development-01/passing/play/n5l1` | `f21b3d041c5b…` | Damage severity triples vs Directed C (`0.33 → 1.00`): curious diversion changed approach timing into a laser hit. | `npx tsx tools/invid/swarm/v2/trial.ts --case development-01/passing/play/n5l1 --arm reference` |
| Guardrail shift | `development-02/passing/play/n5l1` | `1944e4105cf7…` | Player escape lost vs Directed C (`escaped 1 → 0`), while on `n1l0` it flipped the opposite way (`escaped 0 → 1`). | `npx tsx tools/invid/swarm/v2/trial.ts --case development-02/passing/play/n5l1 --arm reference` |
| Hidden-link leak | `development-04/relay/linked/n3l0` | — | Third Scout moved as soon with link `2→3` hidden (`1→2 by sight; 2→3 another way`, booked plant / body). Same in `dev-06`, `dev-13`. | `npx tsx tools/invid/swarm/v2/trial.ts --chains 3 --towns 24` |
| Broken chain | `development-10/relay/linked/n3l0` | — | Propagation stopped after the first link (`1→2 by sight; 2→3 unmoved`). Same in `dev-16`. | `npx tsx tools/invid/swarm/v2/trial.ts --case development-10/relay/linked/n3l0 --arm reference` |

## 10. Four pillars reported separately

1. **Learning:** No learned policy qualified. `#4068` searched 54 new vectors across 2 independent starts (4,370 runs) and put forward `f14117`, which was rejected in validation (`better=false`, `learned=false`, nothing exported). Most of its development gain came from lowering `stretch` (`0.3 → 0.16`) on `reach`, while `notice`, `falseAlarm`, and `leaderless` were already saturated at `1.000` by hand. On development, `learning` (`reference` vs `candidate`) is identically `0.0000` (`negative`).
2. **Causal propagation:** Independently crossing `social` × `orders` shows a genuine, clean causal effect of local visual pose-noticing (`social` `+0.4375`, `interplay` `+0.4375`, `0.000` broken-link notice leaks, `200 ms` median lag across 24 towns) that holds identically with zero Soldier orders (`bothMuted` vs `orderMuted`). That effect is strictly **glance-level** (`came = 0.000` in every cell) and does not scale with crowd size (`slope = 0.0000`). Delivered Soldier orders are **programmed, never emergent**: they drive `leaderless` (`adaptive` `1.000 → 0.500` when muted) and player-encounter escapes (`0.260 → 0.135`), while `orders` on non-`leaderless` kinds is currently blocked by the pre-handover `told` harness defect. Swapping a Scout for a Soldier (`replacement`) changes bodies and shows no causal mechanism (`-0.0004`, `described`). **No claim of emergence is made from score or correlation alone.**
3. **Playability:** Earth continues to ship **Directed C** unchanged by default; `?colony=reference` remains behind Options → Experimental → **Invid colony**. Automated scorecard axes are proxies, not proof of believability — visual clarity, pacing, and feel require David's eye using the playable links and blind pairs in [`../colony.mode.md`](../colony.mode.md) (`?biome=earth&intro=0&cityseed=5&colony=reference`, `?biome=earth&intro=0&cityseed=5&scout=off&invidpose=replay:blind:blast:x`). Two-sided guardrails preserve Decision 0021 (no reward for higher lethality).
4. **Performance & costs:**
   - **Runtime (`../colony.bench.md`):** On desktop at 16 units, `?colony=reference` stays well under the `<1 ms` p95 simulation budget in `quiet` (`+0.058 ms`), `player` (`+0.089 ms`), and `blasts` (`+0.26 ms`), with zero sensing work when off (`37 KB` / `13 KB` gzipped in bundle). It **exceeds** `1 ms` in a synthetic 96-event `flood` (`2.69 ms` at 16, `1.06 ms` at 10) and in emulated 4.6× slowed Chromium (`2.55 ms` in `blasts`, `7.37 ms` in `flood`). **Physical phone hardware remains unmeasured.**
   - **Offline evaluation costs (this run, 4 Vite-bundled workers, Node `v22.17.0`):** Primary `2,776` runs in `2,717 s` (`45.3 min`, `3,678 runs/h`, peak worker RSS `474 MB`); chains `48 × 6 = 288` runs in `130 s`; stress `60` runs (`20` & `50` Scouts) in `167.4 s`; rehearsal `648` runs in `631 s` (`59.4 min` total).

## 11. Exact replay IDs and commands

All digests verified at `112249286` (Node `v22.17.0`), with `development-01/relay/linked/n5l0` (`candidate`) re-run standalone after the batch and confirmed bit-for-bit identical:

| Label | Case | Arm | Digest | Replay command |
|---|---|---|---|---|
| Relay (social on) | `development-01/relay/linked/n5l0` | `candidate` | `6d55d1b84b3dc42a…` | `npx tsx tools/invid/swarm/v2/trial.ts --case development-01/relay/linked/n5l0 --arm candidate` |
| Relay (social muted) | `development-01/relay/linked/n5l0` | `socialMuted` | `4ac74894305c76d7…` | `npx tsx tools/invid/swarm/v2/trial.ts --case development-01/relay/linked/n5l0 --arm socialMuted` |
| Leaderless (orders on) | `development-01/leaderless/killed/n5l1` | `candidate` | `fbb3636845024321…` | `npx tsx tools/invid/swarm/v2/trial.ts --case development-01/leaderless/killed/n5l1 --arm candidate` |
| Leaderless (orders muted) | `development-01/leaderless/killed/n5l1` | `orderMuted` | `da8b332f3a48f408…` | `npx tsx tools/invid/swarm/v2/trial.ts --case development-01/leaderless/killed/n5l1 --arm orderMuted` |
| Passing (Directed C) | `development-01/passing/play/n5l1` | `directed` | `eee4dab3c0d9c48e…` | `npx tsx tools/invid/swarm/v2/trial.ts --case development-01/passing/play/n5l1 --arm directed` |
| Passing (hand-set v2) | `development-01/passing/play/n5l1` | `reference` | `f21b3d041c5bd484…` | `npx tsx tools/invid/swarm/v2/trial.ts --case development-01/passing/play/n5l1 --arm reference` |
| Reach failure (hand-set v2) | `development-02/reach/open/n5l0` | `reference` | `48a330adbce4f71d…` | `npx tsx tools/invid/swarm/v2/trial.ts --case development-02/reach/open/n5l0 --arm reference` |

## 12. Before any future lock opens a protected town

1. **Exempt `t <= handoverMs` from `orders were muted` in `scorecard.reduce.ts`** (or mute before handover in `trial.play.ts`) and check why `development-03/passing` fires `told` while held — otherwise `orders` cannot pass on led player kinds.
2. **Stage or suppress the second mine (`mine:693:0`) in `reserve`'s `leader-second-call`** so `reserve` has 0 stray senses.
3. **Add more validation towns (≥ 10)** if strict `±0.05` guardrails are required on 8-town spreads (as `#4297` warned, both `contact` and `escaped` sit near `±0.05` at 8 towns).
4. **Re-lock on a clean commit** after those fixes (including the `pulsesIn` abandoned-engine fix already landed here), re-run search + validation, and open `final` only once `readinessOf` returns `ready: true`.

## Assumed

- Protected `final` and `reserve` towns were never opened, read, or played; rehearsal ran their script definitions strictly on development towns (`development-01..04`).
- `final.results.json` caps each contrast's `why` array to 20 sample strings alongside exact `whyCount`, so the 3,892 pre-handover `orderMuted` lines do not bloat source control.
- Raw per-run checkpoint files under `test-results/colony-eval/` were kept out of git and removed before finishing.
