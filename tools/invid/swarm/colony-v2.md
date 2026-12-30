# Earth • Invid perception, expression and swarm learning

Implementation spec v2 • 2026-12-30 • builds on Decision 0021, #3513 and #3734

## 1. What success looks like

A player watching from safety can tell what changed in the colony, where interest began and when it subsided. In a quiet town Scouts tend plants and explore. An isolated disturbance may draw a glance, an investigation, a retreat or no response. Nearby creatures can respond to the first Scout. Removing a commander changes coordination. The player can exploit uncertainty. A whole crowd snapping toward an unseen pilot is a failure.

Keep individual Scouts simple. Learn preferences over legal, local alternatives. Surrounding, scattering, recruitment, habituation to lures and regrouping are hypotheses to test. Never award a formation, a gesture, a prescribed route, a kill or faster player capture. Distinguish innate reflexes, shared search reservations, direct sensing, Soldier orders and possible emergence in every report.

Scope is Earth. Preserve Directed C with the hand-set reference as the default and all existing swarm comparison links. Keep v1 results immutable. No new neural runtime, general-purpose event service, city AI rewrite, shared target map, higher live cap or dependency on a particular provider. Extend existing simulation, procedural rigs and tools/invid/swarm. New gameplay is off by default.

## 2. World evidence

Use a small typed value per occurrence in the authoritative 60 Hz simulation. Record stable event ID (tick, source slot and ordinal), family, origin, onset, lifetime, channel strengths and spatial extent. Keep identifying metadata and exact causes on the producer/debug side. Deliver only sensed channel, coarse direction or estimated patch, salience and age to an observer. Never expose the shooter's position from a strike, an actor handle, future route, event truth labels or a live dust emitter. A sound behind a wall is uncertain. Only a legitimate sighting can confirm a target visually. Preserve existing hurt evidence and existing order semantics.

Collect once from completed world steps, including late events. Consume new evidence on the next tick in stable order, reading a common immutable snapshot. Preserve timing of existing direct inputs. Correlate by occurrence to prevent duplicate reinforcement through legacy and new paths. A gun discharge and a distant impact are separate occurrences. One blast heard and seen may reinforce one alert, never count as two exposures. Coalesce persistent emitters into episodes. Refresh from renewed observation only. Lost cues decay locally. A Scout arriving later can see remaining smoke, never hear yesterday's blast.

| World event | Evidence and limits | Discriminating check |
|---|---|---|
| Hand blaster and Cyclone weapons | Preserve the 30 m blaster pulse and Soldier 45 m / 90 m gun hearing, plus Royal settings. Flash requires visible firing point. Record each weapon's real firing path including saddle gun. | Dry fire produces no discharge. Muzzle hidden, impact visible. |
| Glass, wall and ground impacts | Break once on actual pane transition. Short local sound and visible debris at contact. Nearby impact can startle. | Miss in empty air produces no impact. Distant concealed shooter stays unknown. |
| Missile, mine, vehicle explosion and collapse | Sound, line-of-sight flash, lingering smoke where present and terrain vibration. Preserve existing Soldier blasts, buried Trooper shakes and imminent-collapse avoidance. | A wall blocks flash. A late mine reaches listeners exactly once. Chain blasts at distinct locations remain distinct. |
| Cyclone trail | Sample recent ground patches from speed, slip and dry surface using the same emission criteria as dust visuals. Age in place, fade, cap length. No renderer dependency. | No trail at rest or on ineligible surface. With engine silent an observer sees the old patch only. |
| Living surroundings | Preserve running and abandoned engines, loose cells, torn Flowers and locomotion vibration. Stage visible flock takeoff and nearby ally motion or loss using real events when available. | Sealed cell, silent bike and unseen death reveal nothing. Flock movement carries no cause or threat address. |

Prefer existing facts in run.ts, earth/{feel,soldierStep,trooperStep,royalStep,birdStep}. Do not derive stimuli from camera, particles, speakers, frame rate or a graphics setting. Document any unavailable source. No synthetic player cue to fill a gap.

## 3. Who can sense what

| Observer | Contract |
|---|---|
| Scout | Preserve deafness. Eyes, Protoculture and visible neighbor motion. Trial strong nearby ground vibration only when grounded, separately switchable in tools. No audio masquerading as a pulse. |
| Soldier | Vision and hearing, no Protoculture. Local evidence may inform a search. A noise alone cannot grant a confirmed player order. |
| Shock Trooper | Respect surface vision and underground vibration, terrain contact and phase. No seeing through soil. |
| Enforcer | Preserve existing visual and pulse filters and close blind area. Do not silently grant ordinary hearing. |
| Royal | Preserve hue-specific senses, command priority, firing restraint and shelter exemptions. |

For every path document range, units, intensity, age, priority, hearing attenuation, FOV, occlusion, storm, building openings, ground contact and exclusions. Reuse geometry queries. Apply cheap eligibility and range tests before rays. Evaluate the same observations for headless and rendered play. New capability thresholds are experiment tuning, subject to playtesting.

## 4. Attention and memory

Keep the current action controller. Add one bounded short-lived focus per observer and a small decaying familiarity history by sensed family and approximate place. Retain the top eligible cue with a switch margin and minimum dwell. Distinguish an uninterrupted event from a later repetition. Repeated harmless cues can lose salience and recover after quiet. Danger, direct damage and a materially new cue can interrupt. No permanent suppression, self-exciting calls or reseeding off an animation. Seen danger, valid orders, active attacks, safe landing, collapse avoidance, shelter and withdrawal rules retain their existing priority. A weak cue cannot cancel them, repeatedly restart a wind-up or justify blind fire.

Expose only legal options such as briefly orienting, inspecting an estimated patch, continuing existing activity or disengaging. Use existing navigation and threat constraints. Failed investigation can end. Reuse a single bounded weight vector across Scouts of all counts. Other castes use fixed response preferences initially. Keep sensing, action feasibility and rank out of the optimizer. Local influence uses the existing nearest-four/30 m visible-neighbor mechanism. No movement signal can encode a neighbor's private goal. Log direct vs social vs commanded evidence separately.

## 5. Expression

Derive a read-only presentation intent from attention, confirmed action, perceived bearing, onset and confidence. Reuse rounds, notice, search, chase, tend, existing startle/flinch, Soldier and Royal pointing. Inspect actual rigs before adding joints. No fabricated excitement timers or gameplay effects from posing.

| Meaning | Visible cue |
|---|---|
| Quiet | Folded pincers, intermittent eye motion, asymmetrical grooming during idle gaps. Retain plant tending. |
| Novel but uncertain | Eye leads, upper shell cocks sideways, one claw loosens. Aim at the perceived patch. |
| Inspecting | Lean toward a reachable surface, tentative probe, settle or withdraw. Never reach through walls. |
| Suspicious / startled | Low still stance and bounded scan versus sharp recoil, brief freeze and recovery. |
| Defensive | Fold legs and protect the eye with pincers. Cosmetic brace only, no smaller hitbox or implied invulnerability. |
| Conflicting or lost evidence | Brief asymmetric check between remembered bearings only if both are known, otherwise scan locally. |
| Calling / receiving | Reuse commander arm and fist sequence. Recipients orient to the actual caller then the supplied place. After loss show the existing pause. Scouts may visibly alert without inventing an order. |

Use existing caste anatomy, planted feet and attack timing. Scout body roll already signals injury. Give curiosity a separate eye-first timing and one-claw silhouette. Compare with limp, attack wind-up and flinch at street distance with audio and overlay off. Larger silhouettes should read at street distance. Death, damage, airborne/burrow, firing, claw, explicit commands and interaction poses win over ambient layers. Blend back without sliding or snapping. Use bounded deterministic per-ID phase variation only for cosmetic idle detail. Reinforce with sparse original nonverbal sounds on real transitions through existing audio budgets, respecting mute and accessibility. Never feed these sounds back into AI. No sound required for legibility.

Provide a developer pose viewer with forced preview states isolated from live gameplay, normal and slow speed, close/street views, and a real replay alongside it. Capture comparisons, including 16 Scouts. Screenshots alone cannot establish timing. Provide clips or deterministic frame sequences.

## 6. Validation before training

Extend the Earth runner and obstacle course. Add a tools-only five-minute colony observation without a detectable player, forced pursuit, player-directed drift or wave auto-advance. Include quiet intervals, routine tending and isolated disturbances. Confirm no player evidence leaked. A tools-only run must remove the quarry and suppress all pilot, engine, collision, goal and automatic chase effects, with no parked offscreen avatar. Replay with different dummy player coordinates must match. Human review asks what drew attention, how it spread, and whether it faded. Automated scores are proxies, not proof of believability.

Pair cue/no cue, plausible/impossible sensing, correct/false lure, quiet/repeated/novel, danger during inspection, normal and blocked exits, cover, decoy and unseen escape. For propagation isolate one firsthand witness, prevent shared engine, command, damage or direct detection and compare the same frozen weights with neighbor input muted. Include an occluded link and a common-cause control. For Soldier delivery keep the Soldier body present and mute only the order. Test 1, 3, 5, 10 and 16 total live units. Use 20 and 50 offline only. Match randomness, count and start poses within pairs. Track individual opportunities and group outcomes separately.

Reject leaks, illegal actions, stale evidence after expiry, replay mismatches, false orders, blind attacks, frozen waves and confirmed movement loops. Keep negative controls for useful waiting and defensive behavior. Fast CI gets small deterministic cases. Long sweeps use the existing shard rules. No held-out seeds in CI.

## 7. Evaluation protocol and evolution

Before tuning, lock a versioned manifest of current geometry, code, controller, scripts, seeds and scoring. Split whole town and script families into development, validation, one-use final and reserve. Exclude all earlier evaluated towns and aliases from fresh evaluation. Fit only on development. Use validation to select at most one artifact. Invalidate drifted fixtures and resume only compatible checkpoints. Rehearse throw distances, legal starts, counts, eligibility and complete pairs on development. Replace broken cases only under a predeclared blind rule. Do not silently drop misses, deaths or broken scripts.

Report five equally weighted 0–1 axes by town and scenario, with explicit denominators, windows, saturation and failure examples frozen before training.

1. Responsiveness — timely proportionate attention to perceivable changes, penalizing false reactions in matched quiet runs.
2. Collective behavior — local causal benefit under matched cue isolation, without rewarding synchronized stampedes.
3. Adaptation — relax after a false alarm, preserve response to real danger, recover after loss of orders.
4. Biological plausibility proxies — meaningful activity in quiet periods, cue-linked variation and recovery. Reject idle jitter and constant switching.
5. Competence — reachable movement and investigation, low wasted time and completed encounters.

Use development baselines to prove headroom on each axis. If impossible to distinguish success from trivial policies, redesign before locking. Freeze encounter-level damage, player escape, contact, casualties and duration as two-sided difficulty guardrails against today's Directed control. No reward for lethality. Include deliberate bad controls (always chase, always freeze, spam, all turn together). Compare Directed v1, v2 hand-set, evolved, social-muted and order-muted. Use matched town-level uncertainty and publish every axis. Label weak or incomplete evidence inconclusive. Guardrails and thresholds must be encoded before training.

Profile the current runner. Reuse static scene construction, bounded CPU parallelism and deterministic batching where measured safe. Require full-step replay parity, including cold vs cached and resume. Estimate evaluable generations per hour before scaling. No cloud spend, provider dependency, indefinite jobs or new training service. Reuse the offline optimizer. Require multiple complete generations and independent starts. If the budget cannot support that, stop with a throughput report rather than claiming learning. Never tune on final results.

## 8. Delivery

One Earth Experimental switch with current behavior first. Debug controls can isolate channels and pose previews. No authoritative mismatch in shared play. When unsupported, keep the trial solo. A bounded opt-in trace shows producer, sensed vs rejected, reason, focus, selected vs executed action, pose and order origin without feeding privileged data to a policy. Maintain existing production save/network behavior and zero extra sensing work when off.

Benchmark quiet and saturated scenes against Directed on desktop and a phone profile. Report p50/p95/p99, queries, memory, added bytes and worst-case drops. Provisional budget at 16 is under 1 ms additional simulation p95 with no unbounded growth. Measure animation and rendering separately against 16.67 ms. Label physical device gaps. No default change, live cap increase or training promotion without a later decision. A negative result is a valid deliverable with runnable reference comparisons.

## 9. Binding implementation and acceptance details

These constraints apply to every work item. Constants below are starting values for the experiment. Calibrate only on development scenes, then pin them before optimization.

### Evidence ownership

- A direct victim retains the legacy shotFrom exception in run.ts. Bystanders get no shooter attribution. Existing confirmed combat, existing pulse and Soldier command paths stay intact. Never write ambient evidence into Alert.at, shot, quarry, told or the command path. Soldier logic can point at a heard location. Test a pure ambient cue cannot initiate or refresh that chain, aim, fire or pursuit. Reacquiring the player by turning and genuinely seeing them is legitimate.
- Own pending events and tracks in the run, focus and familiarity in the individual. Use plain bounded replayable data. Clear on reset, despawn or wave transition, including ID reuse. Store tick counts, derive variation from event and observer keys without advancing gameplay RNG. Use no wall clock. Pending facts at tick t feed attention at t+1. Accumulate all early and late sources before sealing. Preserve a single legacy response on t where applicable. Passive expression can echo that response without reissuing it.
- Start with 64 pending occurrences, 16 persistent patches globally, one focus and four familiarity entries per observer. Do not replace legacy mandatory inputs. Coalesce by physical occurrence before capping. Prefer dangerous, then stronger, then newer events, tie by canonical ID. Log dropped counts by source. Test reversed insertion, delayed events and saturation. Profiles define when an emitter becomes a new episode. Suppress self-cues. A neighbor's cosmetic flinch, pose, particle or vocalization cannot synthesize another world event.
- Keep ordinary social observation in one path. A nearby ally's fall may be visible. A fleeing Scout can only influence another via its visible local movement, never a second broadcast. Separate a short reflex from the later tactical decision. Initial limits are 12 ticks minimum dwell for weak cues, 120 ticks without new evidence to forget a transient focus, 10 s to recover from a harmless repeat. Track family plus approximate patch, not an emitter ID. Only new independent harmless episodes increment familiarity. Suppress repeated task restarts while a stimulus persists. Store at most one preceding perceived bearing for a brief double take, and clear it on expiry.

### Decision and causality checks

Add a real Scout choice at new salient evidence and a bounded reconsideration point on expiry, interruption or failed approach. Do not just retune the three legacy choices in swarm.ts. Count feasible alternatives, selected intent, executed motion and overrides per case. Prove two extreme legal vectors change executed choices and downstream outcomes in at least two development families. Remove dead parameters or revise opportunities before training.

The comparator is the actual default Directed C, not the historical arm called shipped. Cross neighbor input on/off with delivery on/off independently in tools. Hold all else fixed including shared search reservations, spacing and injuries. Mute all social motion features together. Establish A→B→C with one firsthand witness, two successive visible links and no direct A→C link. Require temporal order and an effect relative to the muted twin. Break the middle link. Exclude direct cues, collisions, shared bookings, orders and subsequent independent sightings as causes before counting propagation. Keep negative results and the number of eligible trials. No inference from a screenshot of a crowd.

### Time, fidelity and budgets

Freeze all experiment clocks on paused or non-simulation steps. Resolve instantaneous visual eligibility against the sealed occurrence-tick world and observer pose before delivery, never a later view around a corner. Recheck persistent patches each tick they are sampled. Cache only immutable geometry. Dust outlives the emitter briefly without following it. Treat bird takeoff as one event per flock episode, with a refractory period. A single impulse must settle without new external inputs. Prove observer movement cannot sustain a bird or dust feedback loop. If geometry changes between production and delivery, a vanished or replaced observer gets no event.

Disable v1 predicate-based encounter reuse (first.md) for v2. A prefix cache is eligible only after full-state differential tests including pending evidence and future ticks. No reuse of outcomes based on old weight calls. Pilot cold and optimized throughput on the same development cases. At least two independent starts, at least five complete generations of eight vectors per start and at least two different development towns per vector. Pair random schedules within generation. Seed one reference. Provisional first search budget is two hours elapsed, at most four workers on available capacity. Separate validation and final stages each have a two-hour elapsed cap. Use atomic resume accounting for elapsed time. If projected minimums cannot fit, report the measured shortfall before opening protected data. Keep the reference playable. No invented partial winner.

### Frozen v2 decision rule

- Fix the number of towns and cases before any protected run. At least eight independent towns for validation and twelve different final towns. Group variants and mirrors. Require full balanced paired coverage of all declared primary comparisons with eligible cases in every town. Use blinded preflight to reject impossible geometry. Stress sizes are separate. Preserve raw missing counts. An invalid or incomplete primary run is inconclusive. No optional stopping or revisiting final results.
- Equal weight per eligible case within family, family within town and town across towns. Publish absolute values and paired deltas with fixed-seed town-cluster 95% intervals. Freeze the mapping from observable events to scores, including quiet false positives, pre-exposure baselines, post-cue windows and treatment of interrupted episodes. No per-tick pseudoreplication or dropped deaths. Reserve at least 0.05 attainable composite headroom and show each axis can distinguish a plausible response from a broken control before fitting.
- Default research bar: gain ≥0.03 on the composite with lower interval above zero against Directed, no axis point loss greater than 0.02, and no hard failures. To credit learning require a separate positive lower bound over hand-set v2. To claim social benefit require a preregistered primary propagation contrast with positive lower bound against its matched mute and success on broken-link controls. Report size trend separately. No claims of emergence from score alone.
- Against Directed on matched player cases, use equivalence bands of ±5 percentage points for player damage incidence, escapes, legitimate contact and casualty fraction, and ±10% of the fixed horizon for capped encounter duration. Include normalized damage severity with ±5 points of starting health. Require paired intervals inside the bands. Exclude player-free scenes from player metrics. Uncertain safety or performance means no promotion. Keep qualitative judgment separate and supply blind-coded replay pairs.

## 10. Handoff

Keep protocol, command index, versions, resource limits, known gaps, evaluation results and replay IDs beside the existing swarm tooling. Report both negative and positive examples. Keep raw traces and generated runs out of source control. A reference-only experiment, a measured negative or a documented feasibility failure closes the relevant research stage. The remaining tools, diagnostics and playable comparison must still be delivered. Do not ask the owner to choose tuning constants or unblock routine development.
