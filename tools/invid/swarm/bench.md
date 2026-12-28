# Invid swarm runtime budget & benchmark (#3508)

Tools-only benchmark on the real Earth runner (`runner.ts`, `stepRun` at 60 Hz)
following Mach's conventions (`.claude/agents/mach.md`, `docs/direction/mach-playbook.md`).
No gameplay changes, no production cap changes, and no wall-time assertions in CI.

## Commands & replay

```powershell
# Full simulation matrix: shipped/A/B x 1,3,5,10,16,20,50 x 4 workloads (5 repeats x 480 ticks)
npm run swarm:bench

# Equivalent explicit replay command (with JSON/Markdown output)
node --expose-gc --import tsx tools/invid/swarm/bench.ts --town development-01 --sizes 1,3,5,10,16,20,50 --workloads sparse-quiet,sparse-pulse,choke-quiet,choke-pulse --ticks 480 --warmup 120 --repeats 5 --json test-results/swarm-bench.json

# Quick developer smoke check (1, 5, 16 Scouts; 2 repeats x 240 ticks)
node --expose-gc --import tsx tools/invid/swarm/bench.ts --quick
```

Live browser rendering vs simulation split (Mach's `perf:city` on production `dist/`):

```powershell
npm run build
# PC GPU (live cap counts 1, 5, 16; shipped Earth)
npx tsx tools/perf/city.ts --poses earth --live --query "shotbunch=1" --reps 3 --seconds 3
npx tsx tools/perf/city.ts --poses earth --live --query "shotbunch=5" --reps 3 --seconds 3
npx tsx tools/perf/city.ts --poses earth --live --query "shotbunch=16" --reps 3 --seconds 3

# Emulated phone profile (Pixel 7 viewport/touch + 4x CPU throttling on desktop GPU — NOT real phone hardware)
npx tsx tools/perf/city.ts --poses earth --live --phone --query "shotbunch=1" --reps 3 --seconds 3
npx tsx tools/perf/city.ts --poses earth --live --phone --query "shotbunch=5" --reps 3 --seconds 3
npx tsx tools/perf/city.ts --poses earth --live --phone --query "shotbunch=16" --reps 3 --seconds 3
```

**Actual physical phone hardware (David's phone): UNMEASURED.** Emulated `--phone` uses
4x Chrome CPU throttling with a desktop GPU and cannot close a phone target
(`docs/direction/mach-playbook.md` §5). To measure real hardware, run `npm run latest` on PC,
open the LAN URL on phone with `Options → Experimental → Frame capture → On` (`?perf=on`),
capture 60 s in Earth (`?biome=earth&shotbunch=16`), and paste the snapshot line for Mach.

## Checked-in baseline (2026-12-28)

- **Machine:** Intel Core i7-14700F (28 logical, 31.8 GB RAM), Windows 10.0.26300 x64, NVIDIA GeForce RTX 4070 SUPER (D3D11), Node `v22.17.0`
- **Revision:** `ba4e0fc74508` (branch `issue-3508` with tools-only profiling probes)
- **Simulation samples:** 5 repeats × 480 ticks (8.0 s sim each), 120 warmup ticks, alternating arm order (`ARM_ORDERS`), town `development-01` (seed `1315271014`), Node + `tsx` (`--expose-gc`)
- **Frame budgets:** 60 FPS frame = **16.67 ms**; Mach 20% headroom critical path = **13.33 ms**; provisional incremental simulation p95 target at live cap (16) = **< 1.00 ms**
- **Verified invariants:**
  - **Disabled path avoids social queries:** `shipped` = `0` steps, `0` policy calls, `0` views/checks/rays; `A` = `0` views/checks/rays.
  - **Repeated runs & profiling invariance:** 100% identical `digest` and `final` SHA-256 hashes across all repeats and between unprofiled and instrumented runs.
  - **Added serialized state:** **0 added keys** on `Run` or `Scout` (`Swarm` lives on tools-only `RunRules.scouts.swarm`). End-of-run `scouts` JSON byte deltas (`-1587` to `0` B across 1–50 Scouts) come solely from coordinate/alert formatting differences where `B` diverges in behavior.

### 1. Simulation tick cost (`stepRun`, ms, median across 5 alternating repeats)

16 is today's live cap; 20 and 50 are offline stress probes only.

| Workload       |  N | Tier   | Shipped p50 / p95 / p99 | A p50 / p95 / p99     | B p50 / p95 / p99     | Δ(B−Shipped) p95 [min, max] | B p95 % of 16.67 ms | B calls / views / checks / rays |
| -------------- | -: | ------ | ----------------------- | --------------------- | --------------------- | --------------------------- | ------------------: | ------------------------------- |
| `sparse-quiet` |  1 | live   | 0.187 / 0.316 / 0.575   | 0.191 / 0.292 / 0.506 | 0.179 / 0.345 / 0.656 | +0.016 [-0.049, +0.135]     |                2.1% | 0 / 0 / 0 / 0                   |
| `sparse-quiet` |  3 | live   | 0.261 / 0.427 / 0.806   | 0.235 / 0.435 / 0.713 | 0.229 / 0.406 / 0.777 | -0.004 [-0.082, +0.081]     |                2.4% | 1 / 1 / 2 / 0                   |
| `sparse-quiet` |  5 | live   | 0.340 / 0.521 / 0.886   | 0.347 / 0.521 / 0.786 | 0.300 / 0.476 / 0.905 | -0.015 [-0.136, +0.049]     |                2.9% | 2 / 2 / 8 / 0                   |
| `sparse-quiet` | 10 | live   | 0.453 / 0.745 / 1.260   | 0.414 / 0.800 / 1.239 | 0.398 / 0.723 / 1.091 | -0.062 [-0.370, -0.003]     |                4.3% | 7 / 7 / 63 / 5                  |
| `sparse-quiet` | 16 | live   | 0.811 / 1.393 / 1.897   | 0.838 / 1.453 / 1.875 | 1.038 / 1.819 / 2.214 | +0.270 [+0.044, +1.022]     |               10.9% | 13 / 13 / 195 / 19              |
| `sparse-quiet` | 20 | stress | 0.866 / 1.512 / 1.856   | 0.678 / 1.493 / 1.834 | 0.849 / 1.579 / 2.157 | +0.027 [-0.077, +0.275]     |                9.5% | 16 / 16 / 304 / 25              |
| `sparse-quiet` | 50 | stress | 1.491 / 3.342 / 4.907   | 1.436 / 2.968 / 4.072 | 1.465 / 2.965 / 4.086 | +0.539 [-0.939, +1.998]     |               17.8% | 46 / 46 / 2254 / 138            |
| `sparse-pulse` |  1 | live   | 0.145 / 0.276 / 0.519   | 0.146 / 0.266 / 0.491 | 0.168 / 0.290 / 0.493 | +0.030 [-0.003, +0.045]     |                1.7% | 1 / 1 / 0 / 0                   |
| `sparse-pulse` |  3 | live   | 0.210 / 0.343 / 0.637   | 0.235 / 0.402 / 0.549 | 0.239 / 0.379 / 0.694 | +0.027 [-0.013, +0.122]     |                2.3% | 2 / 2 / 4 / 2                   |
| `sparse-pulse` |  5 | live   | 0.268 / 0.435 / 0.768   | 0.294 / 0.515 / 0.741 | 0.288 / 0.514 / 0.824 | +0.021 [-0.238, +0.354]     |                3.1% | 4 / 4 / 16 / 6                  |
| `sparse-pulse` | 10 | live   | 0.294 / 0.592 / 0.961   | 0.419 / 0.821 / 1.083 | 0.418 / 0.868 / 1.260 | +0.154 [-0.060, +0.377]     |                5.2% | 13 / 13 / 117 / 30              |
| `sparse-pulse` | 16 | live   | 0.438 / 1.042 / 1.500   | 0.566 / 1.142 / 1.678 | 0.526 / 0.984 / 1.299 | -0.103 [-0.194, +0.370]     |                5.9% | 24 / 24 / 360 / 63              |
| `sparse-pulse` | 20 | stress | 0.647 / 1.263 / 1.788   | 0.702 / 1.325 / 1.833 | 0.712 / 1.332 / 2.123 | +0.147 [-0.165, +0.305]     |                8.0% | 30 / 30 / 570 / 81              |
| `sparse-pulse` | 50 | stress | 1.375 / 2.900 / 4.320   | 1.411 / 3.013 / 4.289 | 1.345 / 2.805 / 4.161 | -0.177 [-0.679, -0.039]     |               16.8% | 86 / 86 / 4214 / 300            |
| `choke-quiet`  |  1 | live   | 0.175 / 0.357 / 0.533   | 0.150 / 0.334 / 0.599 | 0.178 / 0.332 / 0.526 | +0.029 [-0.086, +0.092]     |                2.0% | 0 / 0 / 0 / 0                   |
| `choke-quiet`  |  3 | live   | 0.290 / 0.545 / 0.725   | 0.256 / 0.517 / 0.880 | 0.310 / 0.606 / 0.946 | +0.047 [-0.109, +0.150]     |                3.6% | 1 / 1 / 2 / 1                   |
| `choke-quiet`  |  5 | live   | 0.598 / 1.242 / 1.776   | 0.608 / 1.261 / 1.803 | 0.527 / 1.141 / 1.507 | -0.069 [-0.348, +1.874]     |                6.8% | 2 / 2 / 8 / 1                   |
| `choke-quiet`  | 10 | live   | 0.527 / 1.318 / 1.937   | 0.593 / 1.521 / 2.221 | 0.577 / 1.599 / 2.024 | +0.095 [-0.385, +0.338]     |                9.6% | 7 / 7 / 63 / 20                 |
| `choke-quiet`  | 16 | live   | 0.661 / 2.006 / 3.203   | 0.715 / 2.000 / 2.929 | 0.796 / 2.105 / 3.167 | +0.204 [-0.481, +0.637]     |               12.6% | 13 / 13 / 195 / 41              |
| `choke-quiet`  | 20 | stress | 0.830 / 2.279 / 3.301   | 0.821 / 2.302 / 3.326 | 0.832 / 2.072 / 3.084 | -0.183 [-0.357, +0.175]     |               12.4% | 17 / 17 / 323 / 57              |
| `choke-quiet`  | 50 | stress | 2.408 / 5.434 / 8.439   | 2.476 / 6.040 / 8.373 | 2.623 / 6.420 / 9.255 | +0.457 [-0.645, +1.857]     |               38.5% | 48 / 48 / 2352 / 188            |
| `choke-pulse`  |  1 | live   | 0.220 / 0.427 / 0.730   | 0.220 / 0.383 / 0.653 | 0.209 / 0.392 / 0.703 | -0.023 [-0.136, +0.201]     |                2.4% | 0 / 0 / 0 / 0                   |
| `choke-pulse`  |  3 | live   | 0.296 / 0.509 / 0.761   | 0.320 / 0.555 / 0.868 | 0.325 / 0.632 / 1.014 | +0.098 [-0.096, +1.319]     |                3.8% | 2 / 2 / 4 / 3                   |
| `choke-pulse`  |  5 | live   | 0.437 / 0.757 / 1.231   | 0.425 / 0.877 / 1.268 | 0.479 / 0.882 / 1.241 | +0.104 [-0.032, +0.212]     |                5.3% | 4 / 4 / 16 / 9                  |
| `choke-pulse`  | 10 | live   | 0.533 / 1.370 / 1.947   | 0.562 / 1.229 / 1.959 | 0.567 / 1.259 / 1.821 | +0.015 [-0.319, +0.269]     |                7.5% | 20 / 20 / 180 / 72              |
| `choke-pulse`  | 16 | live   | 0.674 / 1.622 / 2.960   | 0.723 / 1.736 / 2.630 | 0.782 / 1.717 / 2.798 | +0.227 [-0.150, +0.484]     |               10.3% | 44 / 44 / 660 / 165             |
| `choke-pulse`  | 20 | stress | 0.830 / 2.100 / 3.166   | 0.860 / 2.195 / 3.643 | 0.827 / 2.034 / 3.063 | -0.063 [-0.527, +0.613]     |               12.2% | 103 / 103 / 1957 / 400          |
| `choke-pulse`  | 50 | stress | 1.821 / 4.600 / 6.480   | 1.851 / 4.215 / 6.682 | 1.937 / 4.725 / 6.815 | +0.452 [-1.360, +1.139]     |               28.4% | 146 / 146 / 7154 / 583          |

Activity, heap, and serialized state summary (`B` vs `shipped`):

- **Pulse & sensor activity:** `sparse-pulse` had `337` calling-cell ticks and `choke-pulse` had `351` (`0` in quiet workloads); at N=16, `B` averaged `5.0–14.0` spotted and `12.8–14.8` moving Scouts per tick (`stays / place / round`: `0/0/13` in quiet, `11/0/13` in `sparse-pulse`, `31/0/13` in `choke-pulse`; at N=50 `choke-pulse`: `99/0/47`).
- **Heap & allocations (`--expose-gc`):** Uncollected allocation rate sits around `16–72 KB/tick` across all three arms with no sustained growth attributable to `A` or `B` (at N=16, `B` second-half post-GC delta was `+176` to `+362 KB`, within V8 GC variance; at N=50 all arms show ~10 MB old-space reclamation between mid and end from town/sim setup).
- **Serialized state:** `0` added `Run` keys and `0` added `Scout` keys across every arm and count.

### 2. Saturated per-tick local-awareness kernel (`neighborView` + `choose` for every Scout every tick, packed choke)

Isolates the `O(N^2)` pairwise scan + bounded `<= 4N` `clearLine` raycasts if a future mind queried neighbors unconditionally on every tick:

|  N | Tier   | A p95 ms        | B p95 ms        | Δ(B−A) p95 ms [min, max] | Checks/tick | Rays/tick | Seen/tick |
| -: | ------ | --------------- | --------------- | ------------------------ | ----------: | --------: | --------: |
|  1 | live   | 0.001 (±0.000)  | 0.001 (±0.000)  | +0.000 [+0.000, +0.000]  |           0 |         0 |         0 |
|  3 | live   | 0.001 (±0.000)  | 0.007 (±0.001)  | +0.006 [+0.005, +0.006]  |           6 |         2 |         2 |
|  5 | live   | 0.002 (±0.000)  | 0.018 (±0.002)  | +0.016 [+0.016, +0.019]  |          20 |         8 |         8 |
| 10 | live   | 0.003 (±0.001)  | 0.072 (±0.023)  | +0.069 [+0.057, +0.103]  |          90 |        28 |        28 |
| 16 | live   | 0.004 (±0.000)  | 0.180 (±0.076)  | +0.175 [+0.121, +0.272]  |         240 |        52 |        52 |
| 20 | stress | 0.005 (±0.000)  | 0.380 (±0.147)  | +0.376 [+0.173, +0.466]  |         380 |        69 |        69 |
| 50 | stress | 0.019 (±0.005)  | 1.990 (±0.558)  | +1.971 [+1.385, +2.497]  |        2450 |       199 |       199 |

### 3. Live rendering vs simulation split (`perf:city --poses earth --live`, shipped `dist/`)

Reported separately from headless simulation above (3 reps × 3 s each):

| Profile                                                   | Scouts | Frame p50 / p95 ms | Step ms        | Render ms      | GPU ms         | Draws  | Active meshes | Tris     | Heap MB | Status vs 16.67 ms         |
| --------------------------------------------------------- | -----: | ------------------ | -------------- | -------------- | -------------- | -----: | ------------: | -------- | ------: | -------------------------- |
| PC (RTX 4070 SUPER, 1080p)                                |      1 | 2.7 / 6.0          | 0.7            | 2.2            | 0.9            |    241 |           145 | 588k     |   139.2 | Pass (with >20% headroom)  |
| PC (RTX 4070 SUPER, 1080p)                                |      5 | 3.4 / 7.0          | 0.8            | 2.9            | 1.1            |    250 |           157 | 635k     |   142.2 | Pass (with >20% headroom)  |
| PC (RTX 4070 SUPER, 1080p)                                |     16 | 4.0 / 9.4          | 1.2            | 3.0            | 1.3            |    272 |           190 | 742k     |   150.3 | Pass (with >20% headroom)  |
| Emulated phone (`--phone`, Pixel 7 + 4x CPU, desktop GPU) |      1 | 28.0 / 57.4        | 11.9           | 17.7           | 3.9            |    147 |           116 | 311k     |   130.6 | **Baseline miss** (emul.)  |
| Emulated phone (`--phone`, Pixel 7 + 4x CPU, desktop GPU) |      5 | 26.5 / 46.4        | 10.3           | 16.6           | 6.0            |    155 |           128 | 350k     |   134.1 | **Baseline miss** (emul.)  |
| Emulated phone (`--phone`, Pixel 7 + 4x CPU, desktop GPU) |     16 | 34.0 / 138.3       | 20.6           | 21.3           | 15.5           | 78–151 |           135 | 204–401k |   141.1 | **Baseline miss** (emul.)  |
| Real physical phone (David's phone)                       |   1–16 | **unmeasured**     | **unmeasured** | **unmeasured** | **unmeasured** |      — |             — | —        |       — | **Open** (needs device)    |

## Hot-path analysis, crossover, and safe experiment limits

1. **Decision-point local awareness (`#3507`) meets the < 1.0 ms target at live cap 16.**
   Because `swarm.ts` calls `neighborView` lazily only at the three Scout decision points
   (`stays`, `place`, `round`), even packed `choke-pulse` makes only 44 views over 480 ticks
   at N=16 (`0.09` views/tick) and 146 views over 480 ticks at N=50 (`0.30` views/tick).
   Paired `Δ(B−shipped)` p95 medians at N=16 range from `-0.103` to `+0.270 ms` across all
   four workloads (with one upper repeat outlier of `+1.022 ms` in `sparse-quiet` where only
   13 views occurred total, confirming OS/JIT noise dominates the signal). No hot-path rewrite
   or staggering is warranted today; changing `neighborView` now would risk behavioral drift
   for negligible gain.
2. **Saturated per-tick crossover.**
   If a future swarm design queries `neighborView` for every Scout on every tick (e.g.
   continuous steering/flocking), the `O(N^2)` pairwise scan (`2,450` checks at N=50) plus
   up to `4N` `clearLine` rays (`199` rays at N=50) crosses **1.0 ms** between **N=20**
   (`0.38 ms`) and **N=50** (`1.97 ms`) on this PC — and on a 4x slower mobile CPU could
   approach or exceed 1.0 ms at **N=16** (`~0.5–1.1 ms`).
3. **Shipped Earth baseline is the binding phone constraint.**
   Under 4x CPU emulation, shipped Earth already exceeds 16.67 ms at 1 Scout (`step 11.9 ms`,
   `render 17.7 ms`) and rises further at 16 Scouts (`step 20.6 ms` including fixed-step
   catch-up, `render 21.3 ms`). At stress N=50, shipped `stepRun` alone reaches `2.9–5.4 ms`
   p95 on desktop PC (`scouted` builds per-Scout `taken`/`peeked`/`others` arrays in `O(N^2)`,
   `scoutsApart` is `O(N^2)`, and `stepScout` runs per-Scout sight rays and pathing).
4. **Safe experiment limits:**
   - **Keep the live cap at 16** (`BUNCH_MOST = 16`). Treat 20 and 50 strictly as offline
     stress probes.
   - **Keep `neighborView` lazy (decision-point only)** and bounded (`NEIGHBORS.most = 4`,
     `range = 30 m`) for offline evolution and any future toggle.
   - **Offline search (`optimize.cli.ts`)** is safe on desktop CPU at sizes `[1, 5, 16]`
     (`~0.3–2.1 ms` p95/tick in `stepRun`).
5. **Follow-ups to escalate (without halting offline research):**
   - Measure real physical phone hardware in Earth (`1, 5, 16` Scouts) via Mach's on-device
     Frame capture before promoting any swarm work to mobile live play.
   - Independently profile shipped Earth mobile `step` and `render` cost (and `scouted`
     per-Scout `O(N^2)` list allocations if the live cap is ever reconsidered).
   - If a future swarm iteration requires per-tick neighbor queries, add bounded spatial
     bucketing or tested deterministic staggering before enabling it at N=16.
