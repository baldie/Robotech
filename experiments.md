# Mach experiments

## Tried-and-settled index

| Hypothesis | Attempts | State | Last entry |
| --- | --- | --- | --- |
| Perf trend ms alarm is runner noise, not regressions → post ms rises only when they persist (#1994) | 0 (tooling, replayed on history only) | open | E1 |
| GL ReadPixels stall in perf:city logs is a play-time hitch | 0 | closed: it is Babylon's one-time engine-init caps probe | E1 |
| #1949's +12 draws / +12 active meshes on route v1 is a culling leak | 0 | closed: two more hangars' street decks and lamps, intended; halls hide until the eye is below | E1 |
| City `avenue` pose's 7 target draws (vs 74) means the canopy pass is culled there | 0 | closed: sampling artifact, the every-other-frame pass fell on 1 of 3 sampled frames (#2039) | E2 |
| The fighter's geometry is redrawn ~2.5×/frame in the city (camera, sun CSM 151 k tris every frame, canopy 145 k every other frame) and is the largest target cost | 0 | closed on PC (sun CSM costs ~0.3–0.6 ms CPU / 0–0.3 ms GPU on RTX 4070 SUPER); open on phone (`spare` draws 14 / 302 k tris on CSM) | E3 |
| `AcUnits.count` scans all city AC units inside `InstanceSet.updateFixed` → cache in O(1) via `Attachments.version` | 1 | kept (PR #2137, #2136) | E3 |
| `nextGear` scans all `sim.solid` boxes via `floorBelow` every 60 Hz step → use `floorIndex` | 1 | kept (PR #2193, #2138; `--phone` `street --live` `step` `11.4→9.0 ms`, `-21%`) | E5 |
| `kitFrame.instanceMatrix` allocates 16-element arrays per instance in `updateFixed` | 1 | kept (PR #2194, #2139) | E5 |
| Remote Veritechs (`?mpghosts=7`) draw unmerged parts in `sun_CSMShadowMap` (`~1,215` draws/frame) → multi-craft `CasterStandIn` (`addStandIn` + `swapStandIns`) | 1 | kept (PR #2173, #2171) | E4 |
| `shadowRig.ts` draws `29–49` unmerged Veritech parts per `City shadow` cascade and skips `inSquare` cascade-square culling → merged `CityCraftCaster` stand-in + `inSquare` cull | 1 | kept (PR #2210, #2207) | E5 |
| `reliefView.ts` calls `set.replace(nearby(at))` + unfiltered `set.updateFixed(at)` every frame while any building rumbles/sinks (`9.6%` CPU) → `updateFixed(gathered, movingItems)` | 1 | kept (PR #2211, #2208; combined with #2210 pulled PC strike+collapse+10foes `p95` `13.8→12.3 ms`, `step` `4.0→2.0 ms`) | E6 |
| Veritech stand-ins (`CraftSnapshot`, `CasterStandIn`, `CityCraftCaster`) re-bake on 1-frame sub-step gaps between 60 Hz ticks (`28–45` bakes / `398–618 MB` VBO churn in `7.6 s`) and un-merge all `151` upper-body parts while `26` leg parts walk → `POSE_SETTLE_FRAMES = 10` + `aircraftHeading` body/leg split + fast normal/bounds bake | 1 | kept (PR #2231, #2230; PC `2560x1305` uncapped `p95` `26.4→15.6 ms`, `renderP95` `24.4→12.6 ms`; 60 Hz VSync `p95` `27.9→19.4 ms`; missed vsyncs `-86%` to `-94%`) | E6 |
| `craftSnapshot` / hero stand-in body/leg split (#2231) adds ~8 `(legs)` merged meshes + 1 caster where Fighter legs never walk (route v1 draws `283→301`) → one bucket while legs cannot walk | 0 | open (#2311) | E7 |
| Perf trend `p95Ms` flags at `51aa6da3`, `0e06417c`, `7bd9279f` (2026-12-21) are regressions | 0 | closed: runner noise; `0be01376` (contains `51aa6da3`) ran at `1542/2808 ms`, draws flat `285`, no 3-in-a-row (#1994) | E9 |
| #2353 glass sight (`acrossWindows`, sight closure in `mind/world.ts`) raises enemy AI step cost | 0 | closed: `ai:bench` within noise, at most `+4 µs`/step for 10 foes | E9 |
| Car hop (#2404) `props.refresh` every step while cars hop costs measurable step time | 1 | closed: within noise on carside walk (E10) | E10 |
| City looks shipped on by default in #2414/#2415 (outlines, cel shadows, glints) raise held-pose frame time | 1 | closed on cloud: within noise at `street` and `towers`; phone GPU unmeasured | E11 |
| `floorUnder` in main.ts scans all 1,421 building parts per flying brass casing per frame (#2310) → grid query | 1 | kept (PR #2495, #2493), casing step `1.21–1.51 → 0.05 ms` at cap 64 | E12 |
| City air film (`?cityair=film`, #2491) breaks the desktop frame budget | 1 | closed: fits. GPU about `+0.1 ms`, worst frame `p95` `9.8 ms` at `2560x1305` on David's PC; still poses only | E13 |
| Building shadows (`?citysun=long`, #2503), road wear (`?cityrough=sheen`, #2522) and City lights (`?citylights=evening`, #2523) break the frame budget | 1 | closed on desktop: each fits alone, worst frame `p95` `10.1 ms`; all three together (lights at `lived`) `9.8 ms`; real phone unmeasured | E14 |
| Shadows are the Options > Graphics switch that saves most on the phone profile (#2445) | 1 | closed on emulated phone: shadows off `-17.4%` / `-14.7%`; fog, glints, outlines, wear, lights not separable from noise | E15 |
| Air rushing out of raid holes (`?airrush=on`, #2609) slows the raid cutscene on a phone | 1 | closed on emulated phone: +1 draw, time within noise in 3 loads; desktop and real phone untimed | E16 |
| Trend p95 of about 5.9 s at `a6a398b4` and `c7c9866e` is City air's default (#2497) | 0 | closed: slow runner group, same level on 2026-12-21; the +1 draw is City air's pass | E16 |
| `InstanceSet.updateFixed` builds every city placement's matrix before the reach test, a 13-16 ms burst (cloud CPU) on 1 desktop frame in 5 in flight → distance first | 1 | kept (PR #2657, #2655): burst median `-42%` / `-51%` | E17 |
| Trend draws `288→297` at `7d9ef959` is a culling leak | 0 | closed: #2625's longer light casts more, plus lamp pools; mean +5 | E17 |
| Hangar deck texture (#2419) painted per texel in the frame its doors first part → tabulated noise and scuffs, painted a few rows a frame | 1 | kept (PR #2702, #2698): cloud freeze `2458 -> 32 ms` phone, `7649 -> 40 ms` desktop | E18 |
| David's phone hitches at a form change (#2670) are shader compile, then the craft's merged copies baked together 10 frames after the pose settles | 1 | fixed by a builder (PR #2718, #2703); change frame still uploads 19.4 MB | E18 |
| A building's inside built in one frame (`createInteriorView`) hitches a low flight | 1 | closed: the long frames came from the harness clock frozen inside a frame; small real gain in PR #2715 | E18 |
| Trend draws `297 -> 313` at `103f9b55` is a culling leak | 0 | closed: head look on by default (#2669) keeps the head out of the merged craft, `+13.5` draws a frame, also in Fighter; lead open | E18 |
| The craft's close-camera fade (#1090) compiles 21 shaders on the first pull-in, one or two long frames as the craft hits a building → attach it behind the biome card | 1 | kept (PR #2760, #2756): cloud pull-in frame `1134-1346 -> 19-24 ms` phone | E19 |
| Merges from `073e9a56` to `dd56fc0e` (2026-12-23) slow the phone low flight | 0 | closed: p95 `18.9-24.5` before, `20.0-22.5 ms` after, 3 loads each, overlapping | E20 |
| An emulator can prove the three-year device floor (#2793) | 0 | closed by research, nothing run: it uses the PC's own chips; card #2831 offers real phones instead | E20 |
| The craft's merged copies are rebuilt in the frame a form change starts (19.4 MB) → keep the parts' vertices and rebuild 6 frames later, one maker a frame | 2 | kept (PR #2873, #2869): cloud change frame `127-154 -> 46-55 ms` phone, longest later frame `43-45 ms` | E21 |
| Pools with no instances yet (brass, holes, smoke, some props) are precompiled as plain meshes, so their instanced shaders compile mid-play → ask for the instanced shader | 1 | kept (PR #2957, #2954): compiles after ready `6 -> 2` and `7 -> 2`, cloud time gain small | E22 |
| A building's room and glass shaders compile on the first building approached (#2955) → compile them behind the biome card | 1 | kept (a builder's PR #2989, checked by Mach): compiles after ready `2 -> 0`, 3 loads | E23 |
| `stepGuardian` (Guardian, Battloid, and the parked craft while on foot or driving) scans every city box four times a step → plan-only grid | 1 | kept (PR #3000, #2999): step `5.8 -> 2.3 ms` parked, `4.7 -> 1.3 ms` walking | E23 |
| The craft's merged copies link 8 shaders on the first form change after a city join (#3027): same shader, defines listed in another order because the city's light joined meshes already drawn → list them afresh as the light comes on | 2 | kept (PR #3054, #3027): links after the key `8 -> 0`, longest frame `239-265 -> 54-102 ms` | E24 |
| A canvas texture never painted (the lift's button panel) is never ready, so the loading card waits its whole 15 s cap on any run that starts on foot, as every Earth run does (#3094) → upload it blank at creation | 1 | kept (PR #3096, #3094): Earth `capped` 17.5 s -> `ready` 8.5 s, 3 of 3 | E25 |
| Interior furniture kits load on the first approach to a building (#3095) → on Earth, load the kits and their shader behind the card; everywhere, make an office set's meshes as a floor first places them | 1 | kept (PR #3138, #3095): frame at the house `41-55 -> 17-20 ms`, late fetches `4 -> 0` | E26 |
| Trend draws `324 -> 329` at `6de29d42` is a culling leak | 0 | closed, by its own count and not bisected: wings sweep on boost became standard (#3106), which states 6 draws a frame | E26 |
| Trend draws `315 -> 324` at `90211643` is a culling leak | 0 | closed: nozzle steering on by default (#3074) keeps four nozzles out of the merged craft, +10 / +7 draws on alternate frames | E25 |
| A house's furniture is planned, fitted and meshed in the first frame after its walls (#3162) → plan and make it in slices inside the insides' budget, before the inside shows | 1 | kept (PR #3165, #3162): longest frame at three houses `21.9/21.2/23.4 -> 19.3/12.9/11.4 ms`, furniture 1 to 11 frames later | E27 |
| The run's first step falls in the frame the loading card lifts and compiles its code there (#3180) → take four steps behind the black and drop them | 1 | kept (PR #3181, #3180): first frame, city `39.3 -> 19.4 ms`, Earth `32.4 -> 19.3 ms` | E28 |
| The Invid Scouts' thinking (all of a wave plan on one tick) costs frame time | 0 | closed in Node: 12 Scouts, whole step p99 `1.1 ms`, max `2.2 ms` | E28 |
| The Earth town (#2889 to #2897) breaks the frame budget | 0 | closed on cloud counts: 96-130 draws a frame walking on the phone profile, against 306 for a city walk; no real device measured | E25 |
| A join makes the city's views (depots, shops, hangar, beacon, marks, window dolls) only once the player is in the world, about 3 s behind the black card (#3221) → ask for them as the join builds its city | 2 | kept (PR #3225, #3221): in the world behind the card `3.36 -> 1.46 s`, longest frame in flight `76 -> 28 ms` | E29 |
| The Perf trend job overruns its 40 min limit because slow runners take 4.1 s a frame, not a hang (#3260) → fly the same 30 s in 300 frames | 1 | kept (PR #3262, #3260): slow runners record in 26 min | E30 |
| The Invid gaze light waits hidden at unit scale, so the card builds its shader without `NONUNIFORMSCALING` and the right one is built when it first shows, 4 s into Earth's opening (#3283) → give it its uneven scale at creation | 1 | kept (PR #3284, #3283): frame `21.0 -> 5.6 ms`, shaders in play `1 -> 0` | E31 |
| Folding the Cyclone into armour (#2915) hitches on first use | 0 | closed on cloud: 0 shaders linked, longest frame 21 to 26 ms and the same size as before the fold | E31 |
| Searching eye (#3309), dust trails (#3310) and rooftop birds (#3308) hitch or slow Earth on a phone | 1 | closed on cloud CPU: 0 shaders linked, median within noise, dust and birds +1 draw each; graphics-card cost (dust overdraw) unmeasured | E32 |
| A see-through city shader compiles in play on Earth | 0 | closed: only from the `?at=edge` capture pose; default, saddle and yard starts link none | E32 |
| The 32 FPS phone capture (#3365) is a very large page (1464x2722, desktop-site browser line) drawn pixel for pixel, 12 times the usual phone page → limit the pixels a phone draws | 1 | open (PR #3380, off by default): phone pair 2026-12-27 helped, keep; default waits on David's card | E34 |
| Babylon walks every mesh each frame, about 700 of 1,000 switched off in the city (#3365) → offer it only the switched-on ones | 1 | kept (PR #3410, `daa5b52d`): whole frame `-0.49 ± 0.22` and `-0.34 ± 0.34 ms` of about 10, cloud phone settings | E35 |
| The HUD reads `window.innerWidth` after writing styles, forcing 3 layouts a frame (#3365) → cache the size | 1 | rejected: layouts `3 -> 1`, but the whole frame `+0.11 ± 0.28` and `-0.31 ± 0.35 ms`: the work moves after the callback | E35 |
| Sixteen Scouts at once on Earth (#3443, `MOST`) break the frame budget | 0 | open: fits on cloud CPU (`+2.5 ms` middle frame, `+30` draws, 0 shaders in play); real GPU and real phone unmeasured | E36 |
| One or two houses falling with 16 Scouts in view break the frame budget (#3418) | 0 | closed on cloud CPU: two at once 12.8-16.1 ms p95; dust overdraw close up needs a real phone | E37 |
| The town's plain wall shader is dropped while a door is open on Earth, so the first house to fall compiles it again (#3562) → keep one unseen triangle on it | 1 | kept (PR #3567): links in play `1 -> 0`, first drawn frame `1302-1428 -> 172-184 ms` on the software renderer | E37 |
| An Invid Soldier's house map is worked out in one step when it first hears you (#3424, #3569) | 0 | kept (a builder's PR #3577, checked by Mach): the shot frame `67-102 -> 28-58 ms`, none of it the map | E38 |
| A Shock Trooper, an Enforcer or a pink Royal Command Battloid with a crowd of Scouts breaks the frame budget (#3425, #3426, #3432) | 0 | closed on cloud CPU: p95 within the spread of the crowd alone; real phone unmeasured | E39 |
| The Enforcer's beam waits at an even scale, so its shader is built in the frame it first fires (#3625) → stretch it before it is compiled | 1 | kept (PR #3630, merged 2026-12-28): links in play `1 -> 0`, 3 of 3 | E40 |
| A Shock Trooper's body is copied from the model in the frame it first climbs out (#3627) → make three at load | 1 | kept (PR #3631, merged 2026-12-28): that frame `27-59 -> 14-18 ms` | E41 |
| Both Royal Command Battloids, a Soldier and a full wave break the frame budget, with or without a house falling (#3432) | 0 | closed on cloud CPU: p95 9.3-10.4 ms; one 31-34 ms frame after the fall (E37's); real phone unmeasured | E42 |
| A Royal Command Battloid's body is made in the frame its wave sets out (#3716) → make one of each colour at load | 1 | kept (PR #3724, merged 2026-12-29): that frame `118-129 -> 21-28 ms` (wave 19), `64-82 -> 10-11 ms` (wave 16) | E43 |
| A Soldier's body made at load shortens its wave's first frame (#3716) | 1 | rejected: `19-20 -> 17-22 ms` | E43 |
| What merged on 2026-12-29 (Earth's credits, the pale Cyclone paint and helmet, new sounds, brake slide, boot drop, flower shelter) hitches or slows Earth on a phone | 0 | closed on cloud CPU: 0 shaders in play, medians as before, longest frame in the credits 25 ms; paint's graphics-card cost unmeasured | E44 |
| The armour's first salvo into an open house plans all its furniture in that step (#3800) → plan the held houses ahead in the insides' unused time | 1 | kept (PR #3803, merged 2026-12-29): that frame `30-35 -> 11-16 ms` | E45 |
| Every broken prop on Earth rebuilds the Scouts' walking map slowly | 0 | closed in Node: about 1 ms once warm | E37 |
| A house first reached while the armour is high has no ground floor planned, so a salvo from up there could still plan it in one step (#3810) → on Earth plan every floor of the held houses | 1 | kept (PR #3856, merged 2026-12-29): test proves the planning; ride timing shows no regression, no gain seen | E46 |
| The boot's 205 JS files cost a slow phone 14 s of round trips (#3896) → join them into 4 (a builder's PR #3902) | 0 | open, checked by Mach: `72.4 -> 58.0 s` on `npm run budget` (HTTP/1.1), but `57.4 -> 55.6 s` over HTTP/2 and no measurable change on a phone line | E47 |
| Ring-by-ring plants and rocks (#3407, PR #3851) slow the Earth town | 0 | closed on cloud CPU: p50 and p95 overlap, 5 to 7 fewer draws; graphics-card cost of +176k triangles unmeasured | E48 |
| The arm blade (PR #3973) slows Earth on cloud CPU | 0 | closed on cloud CPU: p50, p95 and draws as its base, 0 shaders in play; graphics card and a crowd not tried | E49 |
| What merged `88b87f1d` to `45b8f426` slows Earth | 0 | closed on cloud CPU for frame times; live JS heap grew 146 -> 166 MB, 18 of it from #3884 (Bigger Invid standard) | E50 |
| Babylon keeps one Vector3 per vertex on every skinned copy, for picking nobody does (#3976) → `updatePositionsArray: false` | 1 | open until merged: live heap `166 -> 131 MB` in 3 of 3 loads, frame times unchanged | E51 |
| Planning one house's furniture in one piece freezes the ride through town for 190-275 ms now and then (frame 209-211) | 0 | open, a suspect: 3 of 24 loads at `45b8f426` and E51's fix, 0 of 12 at `88b87f1d` | E51 |
| Dressing an Earth house in one piece makes a 190-900 ms frame (E50/E51's suspect) | 0 | closed: the harness's clock stopped 32.9 ms into a frame, so the planner's time budget never ran out; clock fixed | E52 |
| PR #3977 (bigger Earth city) slows the town | 0 | closed on cloud: median +0.4 to +1.4 ms, +40 draws, +14 MB live heap | E52 |
| The Earth plants and rocks are the town's cost at wave 11 | 0 | closed on cloud: 30 draws, about 50k triangles, 0.6-1.6 ms of 19 ms in town; not the main part | E53 |
| Every `InstanceSet` item is drawn with all its instances out of view → a sphere per instance, asked per camera | 1 | kept (PR #4035, merged 2026-12-30): draws -36% in town, -22% at wave 11, pictures the same; trend draws 328 -> 287 at its merge | E54 |
| Each Scout's and Soldier's body is made in the frame it first lands, and a Soldier's corners are searched again for each (#4134) → make them at load, measure once | 1 | kept (PR #4139, merged 2026-12-31): wave 11's arrival, longest frame `106-124 -> 13-15 ms`, frames over 16.67 `7 -> 0`, 3 of 3 | E55 |
| Getting into a car in the city compiles its shadow shader again: the caster's copy carries vertex colours, so Babylon adds `VERTEXCOLOR` (#4186) → give the caster its shape alone | 1 | kept (PR #4192, merged 2026-12-31): links `1 -> 0` in 8 of 8, that frame's middle `38 -> 27 ms`, ranges overlap | E56 |
| What merged `d70c6c42` to `7de32bbf` (2026-12-31: Scout damage, rider smudges, Trooper's grab, Cyclone poses, Battloid aim) slows Earth or makes a falling house's frame worse | 0 | closed on cloud CPU: p50, p95 and draws as before, 0 shaders in play; the fall frame not reproduced as worse | E57 |
| `driveView` rebuilds the whole "Driven cars" set each time a car joins or leaves it → keep the groups, make only a new kind's | 0 | open, not tried: 4-13 ms for one car's first draw (E57) | E57 |
| Every falling glass shard's floor query reads 69 long kerbs, on `floorIndex`'s always-list by length (#4268) → choose that list by area | 1 | kept (PR #4270, merged 2026-12-31): floor queries 4.2 -> 1.25 ms a frame, barrage p50 and p95 lower in 4 of 4 pairs, cloud | E58 |
| The nightly PC set's longest Scout-fight frames are the game's → its fights ran with the loading card off, so they compiled 11 shaders a player gets behind the card (#4269) | 1 | kept (PR #4273, merged 2026-12-31): 11 -> 1 with the card waited out, cloud; the PC's own reading waits for the next night | E59 |
| A shadow shader is built on the armour's first salvo even with the card on (E59): the `Cyclone missile panels` carry colours and cast through the rig's plain hull material → warm that material once with a coloured triangle behind the card (#4416) | 1 | PR open: links in play `1 -> 0` in 4 of 4, that frame `28-32 -> 23-28 ms` (4 of 4 pairs lower), pictures pixel for pixel the same | E62 |
| The New Veritech's parts are stretched only while they change over, so 5 to 8 `NONUNIFORMSCALING` shaders are built mid-change (#4325) → keep them a hair uneven always, and warm the hidden parts' paint in the scene and the canopy's pass | 1 (3 steps) | open until merged: links `5 -> 0` in 4 of 4, longest frame `132-142 -> 50-55 ms` | E61 |
| The Enforcer's scorch mark (PR #4324) slows Earth | 0 | closed on cloud CPU: within noise, 0 shaders in play; graphics card unmeasured | E60 |
| The sunset's shadow steps (`?sundown=on`) or the gas station blast (`?gaspumps=on`) hitch | 0 | closed on cloud CPU: 7-11 ms a step; blast 22-42 ms at worst, +0.4 to 1.5 ms after; graphics card and phone unmeasured | E60 |
| A black Royal Command Battloid (PR #4414) or the chips off a hit Invid (#4379) slow Earth | 0 | closed on cloud CPU: both as their base, no new shader in play; graphics card and several black ones at once untried | E63 |
| Macross City runs at 22 ms a frame and freezes 2.5-3.1 s on entry on David's PC (sessions of 2026-12-31) | 0 | freezes closed: loading behind the card, counted as play by the recorder (#4417); slow frames not reproduced: the PC was building, and its quiet night draws still city views in 4.4-5.0 ms | E64 |
| The window dolls' view is first made about 1.5 s into a plain city start: one shader and a 63-83 ms frame (cloud desktop, profiled) → ask for it behind the card, as a join does (#3221) | 0 | closed, nothing changed: with the loading card on, the view is made at frame 1 behind the black; one shader and a 29-36 ms frame fall in the fade | E71 |
| The first time the rider leaves the Cyclone, the blaster (shape and shader) and the pilot's four-bone painted shadow shader are made in play (#4469) → make both behind the card | 1 | kept (PR #4471, merged 2027-01-01): links in play `2 -> 0`, the two frames `136-159 -> 97-110 ms` | E66 |
| One broken prop makes every kind of Invid's map of the town again in one step (#4470); E37 measured Scouts only | 1 | kept (a builder's PR #4474, checked by Mach): each later break 15-17 -> 1.7-1.8 ms in Node, the first about 5 ms dearer | E67 |
| The endless waves of #4360 (up to 4 Battloids, 16 Invid out) cost more than the old wave 11 (#4445, #3414) | 0 | closed on cloud CPU: waves 9, 14 and 16 cost less; real phone unmeasured | E68 |
| `noticed` events cause David's phone hitches (#3414) | 0 | closed: it is a state set on every step an Invid sees a pilot on foot; capture fix is #4472 | E66 |
| A fight in the hive's chamber (#4367, PR #4484) costs a phone more than a street fight | 0 | closed on cloud CPU and software pixels: p95 10.6-12.5 against 17.2-19.5 ms, 70 draws against 124; real phone owed | E69 |
| Flying the Alpha (#4488) slows Earth or hitches | 0 | closed on cloud CPU: p95 7.6-11.0 ms, boarding one 29-40 ms frame, losing it one 41 ms frame, 0 shaders when boarded the normal way; real phone owed | E70 |
| The missile circus (#4559) looks ahead through doorways, so an early salvo on Earth plans whole houses in its step (#4661) → look ahead at the shut shells | 1 | kept (PR #4663, merged 2027-01-02): planning `40-57 -> 0 ms` a run, salvo's longest frame middle `67.5 -> 36.5 ms`, 8 pairs | E75 |
| A killed Invid's drop plans the house beside it in one step (#4662) | 0 | open, ticket filed, seen in Node only | E75 |

## Experiments

### E1 — First run: cloud reference, no change tested

- **Status:** no-change
- **Commit:** bfad7375 · **PR:** none
- **Device / profile:** cloud-swiftshader (headless Chromium, SwiftShader Vulkan, 4 cores); budget on emulated Fast 3G + 4x CPU
- **Scenario:** `perf:city` all 17 poses, seed 5, hold, 2 s × 3 reps; `perf` route v1, 600 frames, ghosts 0, 1 rep; `budget` cold load
- **Prior attempts:** never tried (first Mach run)
- **Hypothesis:** none. This run sets the reference and triages the open suspects (15 trend comments on #1454, a count step on main, GL stall warnings).
- **Rejection criterion:** n/a
- **Before / after:** reference only. See `snapshots.jsonl` (run mach-20261217T2240Z) and `reference.json`. Route: draws 312, meshes 174, p50 598 ms, p95 790 ms (SwiftShader). City: 159–233 draws, 0.73–0.88 M triangles per pose; the canopy's fighter-only pass is 67–68 draws / ~296 k triangles every other frame in every pose but `avenue` (7 target draws there). Budget: flyable 65.2 s, 8.82 MB, within budget.
- **Wider suite:** n/a
- **Visual evidence:** none (no change)
- **Outcome:** 
  - **Trend comments:** all 15 are runner noise. The p95 spans 2.4–6.2 s over 96 runs while counts stay flat; the rule is a ticket, #1994.
  - **Count step:** draws 299→312 at f9ce41a, from #1949 (more hangars), intended.
  - **ReadPixels:** Babylon's boot caps probe.
  - **Phone target:** unverifiable; filed #1993 for an on-device capture.
- **Rollback:** n/a
- **Next action:** 
  - Check whether the `avenue` pose's 7 target draws, against 74 everywhere else, means the canopy pass is culled there or that the fighter is out of view.
  - Look at the fighter's ~296 k triangles in its own refraction pass, every other frame. It is the largest single target cost on cloud; measure it with `--query canopy=` against a GPU before any change.
  - Rotate one less-tested scenario (combat with several foes and missiles, playbook §4) with `perf --phone --json`.

### E2: what the city's target passes draw (diagnosis, no change)

- **Status:** no-change
- **Commit:** a7f4c58b · **PR:** none · **Ticket:** #2039 (probe misattribution)
- **Device / profile:** cloud-swiftshader (headless Chromium, SwiftShader Vulkan)
- **Scenario:** `perf:city` poses street, avenue, towers, seed 5, hold, 2 s × 3; plus a one-off page script counting WebGL draws and triangles per framebuffer (`drawElements*` wrapped by an init script, frames cut by `__robotechPerf.listen`), street with and without `?shadows=off`
- **Prior attempts:** never tried (E1 next action)
- **Hypothesis:** E1's "canopy pass 67–68 draws / ~296 k tris" and avenue's 7 target draws. Which pass is which?
- **Rejection criterion:** n/a (diagnosis)
- **Before / after:** street, per frame: camera 147–149 draws / ~546 k tris; sun CSM 2048² 7 draws / 151,253 tris **every frame** (the craft's caster stand-in; gone with `?shadows=off`); canopy 256² 67 draws / 145,205 tris every other frame. Avenue: the same two passes. E1's 296 k was CSM + canopy summed; the canopy alone is 145 k.
- **Outcome:**
  - Avenue's 7 was the median picking frames without the alternate-frame canopy pass. The pass is not culled there.
  - `perf:city` names the CSM's draws as 0. Filed #2039 (tooling).
  - Fighter geometry ≈ 145–151 k tris drawn ~2.5×/frame: about 220 k of the ~840 k tris per frame in the city are repeat fighter draws. The stand-in already merges draws (#795, exactness first); the remaining lever is triangle count. Candidate (untested): a decimated caster for the CSM and/or a decimated fighter for the 256 px canopy target. Both alter pixels slightly → perf:same + Lark/Scout before building, and only if a real GPU shows the passes matter.
  - Trend: #1994's 3-in-a-row rule holds. 3965715 and a12cada flagged and stayed silent; the one comment since (3918e56) predates the rule. Runner speed is bimodal (p50 ~1950 vs ~2800 ms) with counts flat.
  - Active meshes 174→175 in 3918e56..5c6ca4f (#1789 / #1979 / #1994 merges): +1, noted, not chased.
- **Rollback:** n/a
- **Next action:**
  - Real-GPU ms for `?shadows=off` and `?canopy=` deltas at street and spare (David's PC via a Tower slot, or the #1993 frame capture on the phone).
  - The less-tested scenario rotation (combat with several foes and missiles, `perf --phone --json`) is still owed.

### E3 — Real-GPU PC baseline, live street CPU profile & AcUnits.count O(1) cache

- **Status:** kept
- **Commit:** `1e88624f` (baseline) → `90ff0587` · **PR:** #2137 (closes #2136)
- **Device / profile:** `david-pc` (RTX 4070 SUPER D3D11, `1920x1080`, uncapped) and `cloud-phone-emulated` (Pixel 7, 4x CPU)
- **Scenario:** `perf:city` all 17 held poses; `?shadows=off` on `street,spare`; `street --live` (5 reps × 3 s); `perf:city --phone` (`street,canyon,alley,spare` held + `street --live`); `budget`; 4 s steady-state CDP CPU profile on `street --live`
- **Prior attempts:** never tried
- **Hypothesis:** `acUnitView.ts`'s `InstanceSet` poser reads `AcUnits.count` (`src/core/city/acUnits.ts:447`) for every unit in gather reach during `updateFixed(eye)`. `AcUnits.count` iterated all `this.units` in the city (`208.7 ms` / `4.5%` CPU in 4 s `street --live` profile), causing frame spikes when `eye` crosses `GATHER_SLACK` (20 m). Caching `AcUnits.count` in O(1) via `Attachments.version` + `fallsVersion` should cut `street --live` `p95` frame spikes.
- **Rejection criterion:** No improvement in `street --live` `p95` beyond rep-to-rep spread, or any test / `perf:same` regression.
- **Before / after (`street --live`, 5 reps × 3 s, RTX 4070 SUPER):**
  - Before (`1e88624f`): `p50` `11.3 ms` (`7.4–13.4`), `p95` `25.8 ms` (city-interior reps 1–3: `25.8`, `29.3`, `27.4 ms`; edge reps 4–5: `18.8`, `14.8 ms`), `step` `3.1 ms`, `render` `8.9 ms`, `gpu` `5.0 ms`, `heap` `156.9 MB`.
  - After (`90ff0587`): `p50` `11.7 ms` (`7.8–13.6`), `p95` `22.1 ms` (city-interior reps 1–3: `22.6`, `23.5`, `22.1 ms`; edge reps 4–5: `16.7`, `14.9 ms`), `step` `3.2 ms`, `render` `8.5 ms`, `gpu` `5.9 ms`, `heap` `136.1 MB`. City-interior `p95` dropped `3.2–5.8 ms` across every rep with zero overlap; `AcUnits.count` dropped from `208.7 ms` (`4.5%`) to `0 ms` in the 4 s CDP profile.
- **Wider suite:**
  - `david-pc` held (all 17 poses, `1e88624f`): `200.0–312.5 FPS` (`p50 3.2–5.0 ms`, `p95 4.1–6.0 ms`, `gpu 1.0–1.6 ms`); `#2051` confirmed (`avenue` `sun_CSMShadowMap 7.0`, `opaqueSceneTexture 33.5` on `346/692` frames).
  - `?shadows=off` (`1e88624f`, 5 reps): `street` `p50 3.9→3.5 ms`, `render 3.1→2.8 ms`, `gpu 1.2→1.2 ms`; `spare` `p50 5.0→4.2 ms`, `render 3.8→3.2 ms`, `gpu 1.6→1.3 ms`.
  - `--phone` (`1e88624f`, Pixel 7 + 4x CPU): held `street` `p50 23.5 ms` (`p95 30.7`, `step 3.9`, `render 18.6`); `live` `street` `p50 39.6 ms` (`p95 67.5`, `step 13.4`, `render 22.9`).
  - `budget` (`1e88624f`): `70.9 s`, `8.99 MB`, `269` reqs (within `72.5 s`, `9.65 MB`, up from `65.2 s` / `8.82 MB` at E1).
- **Visual evidence:** `perf:same` (`spare`, `street`): `spare` `7417 px` vs noise `7760 px` (`same`); `street` `3491 px` vs noise `10402 px` (`same`).
- **Outcome:** Kept (PR #2137). Also filed #2138 (`nextGear` `floorBelow` linear scan over `sim.solid`, `5.3%` CPU) and #2139 (`kitFrame.instanceMatrix` array allocs, `4.4%` CPU).
- **Rollback:** revert PR #2137.
- **Next action:**
  - Review PR #2137 once CI/visual pass.
  - Benchmark/fix #2138 (`nextGear` -> `floorIndex`) and #2139 (`kitFrame.instanceMatrix` zero-alloc) to pull `street --live` `p95` under `13.33 ms` on PC and reduce phone CPU.
  - Investigate `City shadow 0/1` redrawing every frame during flight (`~120` draws/frame on PC) and rotate to combat/missiles scenario.

### E4 — Playbook §4 combat & multiplayer rotation + remote Veritech `CasterStandIn`

- **Status:** kept
- **Commit:** `f20e6b74` (baseline) → `13cc31e5` · **PR:** #2173 (closes #2171)
- **Device / profile:** `david-pc` (RTX 4070 SUPER D3D11, `1920x1080`, uncapped, quiet hardware `local 1 of 2`) and `cloud-phone-emulated` (Pixel 7, 4x CPU)
- **Scenario:** `perf:city --poses street --live --query mpghosts=7` (5 reps × 3 s) on `david-pc` and `--phone`; wider suite: `street --live` (0 ghosts) on `david-pc` and `--phone`, plus `chase --live --query wave=3` (combat rotation, 5 reps × 3 s) on `david-pc`
- **Prior attempts:** never tried (E2/E3 only measured single-player local fighter CSM cost)
- **Hypothesis:** `lighting.standIn` (`src/render/lighting/index.ts:168`) only held a single `CasterStandIn` slot for the local player's craft, so `castingCopy` (`src/render/mp/remoteCraft.ts:166`) drew all ~160 unmerged opaque parts of every remote Veritech into `sun_CSMShadowMap` (`1,153–1,245` CSM draws/frame on PC, `658–822.5` on `--phone`), pushing 8-player multiplayer (`?mpghosts=7`) on David's PC to `12.1 ms p50 / 19.2 ms p95` (`1,887` total draws/frame, failing 60 FPS `16.67 ms`). Generalizing `Lighting` to a `Set<CasterStandIn>` (`addStandIn` + `swapStandIns`, built once per frame across sampled cascades) and wiring `game.standIn` through `startMpTabs` -> `castingCopy` should cut `sun_CSMShadowMap` draws by >85% and pull David's PC `mpghosts=7` `p95` under `16.67 ms`.
- **Rejection criterion:** `sun_CSMShadowMap` draws do not drop as predicted, `david-pc` / `--phone` frame-time improvement does not exceed rep-to-rep spread, or any unit test / `perf:same` regression occurs.
- **Before / after (`street --live --query mpghosts=7`, 5 reps × 3 s):**
  - **`david-pc` (`RTX 4070 SUPER`, `1920x1080`):**
    - Before (`f20e6b74`): `p50` `12.1 ms` (`82.6 FPS`), `p95` **`19.2 ms`**, `step` `2.3 ms`, `render` `9.8 ms` (`targets` `1.8 ms`), `gpu` `7.9 ms`, total draws `1,887` (`930–1,952`), `sun_CSMShadowMap` **`1,153.0–1,244.5`** draws/frame (interior) / `658.0–875.7` (edge), heap `168.9 MB`.
    - After (`13cc31e5`): `p50` **`9.9 ms`** (`101.0 FPS`), `p95` **`15.3 ms`**, `step` `2.1 ms`, `render` **`7.8 ms`** (`targets` **`0.6 ms`**), `gpu` **`4.5 ms`**, total draws **`685`** (`330–751`), `sun_CSMShadowMap` **`98.1–106.5`** draws/frame (interior) / **`56.0–91.4`** (edge), heap `167.8 MB`. Cut `1,111–1,138` CSM draws/frame (`-91.5%`), `-43%` GPU time, and brought `p95` under `16.67 ms` (`15.3 ms`).
  - **`--phone` (Pixel 7 + 4x CPU):**
    - Before (`f20e6b74`): `p50` `79.4 ms` (`12.6 FPS`), `p95` `190.4 ms`, `step` `20.9 ms`, `render` `50.2 ms` (`targets` `8.5 ms`), `gpu` `29.5 ms`, total draws `972` (`817–1,036`), `sun_CSMShadowMap` `658.0–822.5` draws/frame.
    - After (`13cc31e5`): `p50` **`72.3 ms`** (`13.8 FPS`), `p95` `186.4 ms`, `step` `20.5 ms`, `render` **`44.8 ms`** (`targets` **`3.0 ms`**), `gpu` **`19.0 ms`**, total draws **`369`** (`216–439`), `sun_CSMShadowMap` **`54.3–66.2`** draws/frame (`-91.5%` to `-92.0%`, `-603` draws/frame, `-5.4 ms` render CPU, `-10.5 ms` GPU).
- **Wider suite:**
  - `david-pc` single-player `street --live` (quiet hardware, 5 reps): before (`f20e6b74`) `p50 5.5 ms` (`4.8–5.9`), `p95 10.0 ms` (`6.3–11.3`), `step 1.2`, `render 4.1`, `gpu 2.0`, `CSM 7.0`; after (`13cc31e5`) `p50 5.2 ms`, `p95 9.3 ms`, `step 1.2`, `render 4.0`, `gpu 1.9`, `CSM 7.0` — holds `<= 13.33 ms` target cleanly (confirming E3's `11.7/22.1 ms` was competing local builder CPU load).
  - `david-pc` combat rotation `chase --live --query wave=3` (5 reps): `p50 3.7 ms` (`270.3 FPS`), `p95 4.9 ms`, `step 0.7`, `render 2.9`, `gpu 1.2`, `draws 191` (`191–273`), `sun_CSMShadowMap 14.0–28.0` draws/frame (`205k–410k` tris/frame) — holds `<= 13.33 ms`.
  - `--phone` single-player `street --live` (5 reps): `p50 34.8 ms` (`28.7 FPS`), `p95 67.9 ms`, `step 11.4`, `render 25.4`, `gpu 5.9`.
- **Visual evidence:** `perf:same` (`f20e6b74` vs `13cc31e5`): `spare` `8,405 px` vs `8,685 px` noise (`same`); `street` `5,065 px` vs `5,506 px` noise (`same`); `street&mpghosts=7` `7,864 px` vs `13,067 px` noise (`same`).
- **Outcome:** Kept (PR #2173, closes #2171). Note: camera-pass draws for remote Veritechs (`+187–205` draws across 7 remote craft) remain unmerged because remote craft apply per-seat `renderOverlay` / `overlayColor` tints (`remoteCraft.ts:66`), which `createCraftSnapshot` does not yet preserve.
- **Rollback:** revert PR #2173.
- **Next action:**
  - Verify PR #2173 lands cleanly; test overlay-preserving `createCraftSnapshot` for remote Veritechs (`~200` camera draws -> `~30` in `mpghosts=7`) to push PC 8-player `p95` from `15.3 ms` under `13.33 ms`.
  - Tackle #2138 (`heightAbove` -> `FloorIndex`) and #2139 (`kitFrame.instanceMatrix` zero-alloc) to cut `--phone` `step` (`11.4 ms`) and `render` (`25.4 ms`) CPU, and rotate to simultaneous building destruction / mode transitions (playbook §4).

### E5 — Playbook §4 simultaneous destruction/strike/on-foot rotation + merged `City shadow` Veritech stand-in & square cull

- **Status:** kept
- **Commit:** `d930719b` (baseline) → `142a326a` · **PR:** #2210 (closes #2207)
- **Device / profile:** `david-pc` (RTX 4070 SUPER D3D11, `1920x1080`, uncapped, `local 1 of 2`) and `cloud-phone-emulated` (Pixel 7, 4x CPU)
- **Scenario:** `perf:city --poses chase --live --settle 4 --reps 5 --seconds 3 --query "beaconpose=strike&beaconfire=4500&shotfoes=10&shotruin=near:falling&shotwrecks=6"` (Playbook §4 simultaneous Destroid strike volley, collapsing building, 10 battle pods, 6 car wrecks, parked Guardian, rooftop pilot on foot); wider suite: `street --live` on `david-pc` and `--phone`, all 17 held poses on `david-pc`, and `budget`
- **Prior attempts:** never tried (`E3` noted `City shadow 0/1` redrawing every frame during flight; `E2/E4` only merged `sun_CSMShadowMap` stand-ins)
- **Hypothesis:** `craftCasters()` (`src/render/city/shadowRig.ts:260`) pushed `29–49` individual unmerged `Object_*` Veritech parts (`15–19` on lowPower) directly into `City shadow 0` (and `City shadow 1` when `playerFocus(scene)` is active on foot: `98` draws/frame across the 2 cascades!) all sharing the position-only `hullMaterial`, and skipped `inSquare` cascade-square culling (`:330`). On `chase --live` (`strike + collapse + 10 pods`), `david-pc` missed 60 FPS at `p95` (`10.8 ms p50 / 17.7 ms p95`, `519` draws/frame; `?cityshadows=off` isolated City shadows at `+4.2 ms p50 / +5.7 ms p95`). Baking a position-only merged `City shadow craft stand-in` while the craft's pose holds under `fighter` (with live-parts fallback during active transformations/gear movement) and culling craft casters via `inSquare` per cascade should cut `48–97` shadow draws/frame and bring `david-pc` `p95` under `16.67 ms`.
- **Rejection criterion:** `City shadow` draw counts do not drop as predicted, `david-pc` / `--phone` frame-time improvement does not exceed rep-to-rep spread, or any unit test / `perf:same` / `shadows` regression occurs.
- **Before / after (`chase --live --query "beaconpose=strike&beaconfire=4500&shotfoes=10&shotruin=near:falling&shotwrecks=6"`, 5 reps × 3 s):**
  - **`david-pc` (`RTX 4070 SUPER`, `1920x1080`):**
    - Before (`d930719b`): `p50` `10.8 ms` (`8.8–13.2`, `92.6 FPS`), `p95` **`17.7 ms`** (`16.1–18.3`, 4/5 reps `> 16.67 ms`), `step` `4.0 ms`, `render` `7.7 ms`, `gpu` `5.1 ms` (`3.88–5.26`), total draws `519` (`camera 254`, `targets 265`: `City shadow 0` **`113.0`**, `City shadow 1` **`125.0`**, `City shadow pilot` `1.0`, `sun_CSMShadowMap` `26.0`), heap `150.1 MB`.
    - After (`142a326a`): `p50` **`7.9 ms`** (`7.6–11.0`, `126.6 FPS`, **`-26.9%`**), `p95` **`13.8 ms`** (`13.4–16.7`, steady reps 2–5 `13.4–14.7`, **`-22.0%`**, zero overlap on reps 2–5), `step` `3.2 ms`, `render` **`5.6 ms`** (**`-27.3%`**), `gpu` **`3.0 ms`** (`2.89–3.44`, **`-41.2%`**, zero overlap across all 5 reps), total draws **`424`** (**`-96` draws/frame**, `City shadow 0` **`65.0`**, `City shadow 1` **`77.0`**, `-40.3%` City shadow draws), heap `150.8 MB`.
  - **`--phone` (`Pixel 7 + 4x CPU`):**
    - Before (`d930719b`): `p50` `108.2 ms` (`9.2 FPS`), `p95` `191.4 ms`, `step` `15.1 ms`, `render` `49.6 ms` (`targets 3.9 ms`), `gpu` `8.8 ms`, `City shadow 0` `58.0` draws/frame.
    - After (`142a326a`): `p50` **`42.2 ms`** (`23.7 FPS`, **`-61.0%`**, `+157%` FPS), `p95` **`68.5 ms`** (**`-64.2%`**), `step` `11.6 ms`, `render` **`28.1 ms`** (`targets 2.2 ms`, **`-43.3%`**), `gpu` **`6.8 ms`** (`-22.7%`), `City shadow 0` **`40.0`** draws/frame (`-18` draws/frame, `-31.0%`).
- **Wider suite:**
  - Confirmed #2173, #2193 (#2138 `floorIndex`), and #2194 (#2139 `kitFrame` zero-alloc) landed on `main`: `--phone` `street --live` `step` dropped **`21%` (`11.4 → 9.0 ms`)** and `p95` dropped `67.9 → 63.1 ms`; `budget` holds at **`66.9 s`, `8.90 MB`, `256` requests** (within `72.5 s` / `9.65 MB`).
  - `david-pc` `street --live` (`5 reps × 3 s`): `City shadow 0` draws dropped across every rep from `39.1–66.0` to **`10.7–36.5` draws/frame** (`-28.4` to `-29.5` draws/frame, `-45%` to `-73%`).
  - `--phone` `street --live` (`5 reps × 3 s`): `City shadow 0` draws dropped across every rep from `21.1–39.9` to **`9.9–28.0` draws/frame** (`-11` to `-14` draws/frame).
- **Visual evidence:** `perf:same` (`d930719b` vs `142a326a`): `spare` `10,784 px` vs `11,098 px` noise (`same`); `street` `12,569 px` vs `20,305 px` noise (`same`); `chase&beaconpose=strike&shotfoes=10` `0` shadow pixel changes (`355 px` on real-clock blinking red beacon LED only). `npm run shadows`: `0 uncast` across all 6 shot moments.
- **Outcome:** Kept (PR #2210, closes #2207; all 10 `ci` + `visual` check-runs green on `142a326a`, eligible for `merge-sweep` without extra review gate per `#2154`). Also isolated and filed #2208 (`reliefView.ts` rebuilding `nearby` placements + unfiltered `updateFixed` every frame for 7.5 s while any building rumbles/sinks, `467.5 ms` / `9.6%` CPU in 4 s CDP profile, explaining rep 1's remaining `16.7 ms p95` collapse peak).
- **Rollback:** revert PR #2210 (`git revert 142a326a`).
- **Next action:**
  - Post daily runtime status handoff on #1454 on the first run after 07:00 UTC.
  - Verify PR #2210 lands cleanly; tackle #2208 (`reliefView.ts` moving-only `updateFixed` without per-frame `set.replace(nearby)`) to pull rep-1 peak building-collapse `p95` (`16.7 ms`) under `13.33 ms` on `david-pc` and cut `--phone` collapse CPU.
  - Rotate to active Fighter↔Guardian↔Battloid transformation frames & sustained 10-minute play (memory growth / GC stalls, playbook §4).

### E6 — Reproduce `#1993` `2560x1305` PC capture + Playbook §4 mode-transition/walking rotation & stop Veritech stand-in bake thrashing

- **Status:** kept
- **Commit:** `50714791` (baseline) → `888a0ec2` · **PR:** #2231 (closes #2230)
- **Device / profile:** `david-pc` (RTX 4070 SUPER D3D11, `2560x1305` CSS at DPR 1.5, drawn at `2560x1305`, both uncapped and 60 Hz VSync, quiet hardware `local 0 of 2`) and `cloud-phone-emulated` (Pixel 7, 4x CPU)
- **Scenario:** `7.6 s` active `Fighter ↔ Guardian ↔ Battloid` mode transitions + Guardian/Battloid walking + mouse-aim turns in Macross City (`?biome=city&at=street&cityseed=5&intro=0&biomecard=off&perf=on`, `5` reps each across PC uncapped, PC 60 Hz VSync, and `--phone`); wider suite: `2560x1305` DPR 1.5 `chase` at `t = 24..35 s`, `street --live` (`2560x1305`), `chase --live` strike+collapse+10foes (`1920x1080`), all 17 held poses (`1920x1080`), `perf` route v1, `budget`, `shadows`, `perf:same`, and fake-clock pixel diff
- **Prior attempts:** never tried (`E5` next action queued active `Fighter↔Guardian↔Battloid` transformation frames & `#1993` real-play PC capture reproduction)
- **Hypothesis:** Reproducing David's `#1993` PC capture (`b40387e`, `2560x1305` DPR 1.5, `p50 20.4 / p95 42.9 ms`, `renderP95 32.1 ms`, `jsHeapMB 625`, `47–49.2 ms` hitches with `events: ""`) showed pure Fighter flight at `2560x1305` DPR 1.5 already holds `4.5 ms p50 / 10.2 ms p95` (`jsHeapMB 368`), whereas active Veritech transformations and Guardian/Battloid walking reproduce the exact signature (`p95 26.4–27.9 ms`, `renderP95 24.4–25.2 ms`, `jsHeapMB 631`, `45–69 ms` hitches with `events: ""`). V8 CPU profiling + `WebGL2RenderingContext.bufferSubData` instrumentation isolated two compounding causes across `CraftSnapshot`, `CasterStandIn`, and `CityCraftCaster`:
  1. `run.mode` (`progress`, `stand`, `park`, `crouch`, `canopy`, `gait`) and `run.gear` step only on the fixed 60 Hz tick (`16.67 ms`), so any render frame executing `0` fixed steps (`held === 1`, occurring between 60 Hz ticks above 60 FPS and under 60 Hz VSync jitter) triggered all 3 stand-ins to re-bake ~330k vertices (`CasterStandIn.bake()` running 151k per-vertex `Math.hypot` calls + `refreshBoundingInfo()` double vertex/index rescan) and upload `15.6 MB` of VBOs (`25–46 ms` stall), `28–45` times in `7.6 s` (`398–618 MB` VBO churn), only to discard the bake on the next catch-up step.
  2. Watching under `fighter` (above `aircraftHeading.position.y = gait.bob`) and merging all `177` meshes as one monolithic pose group un-merged all `151` rigid upper-body meshes (`85.3%`) whenever the `26` leg meshes walked (`861–869` peak draws).
  Adding `POSE_SETTLE_FRAMES = 10`, watching/parenting under `aircraftHeading` with separate `body` (`151` parts) vs `leg` (`26` parts) buckets, and eliminating per-vertex `Math.hypot` + `refreshBoundingInfo()` rescans during `bake()` should cut VBO uploads by `~90%` and pull PC uncapped `p95` under `16.67 ms` and `renderP95` under `13.33 ms`.
- **Rejection criterion:** `david-pc` (uncapped & 60 Hz VSync) `p95` / `renderP95` improvement does not exceed 5-rep spread, `bakeFrames` do not drop to settle-only events, or any unit test / `perf:same` / fake-clock diff / `shadows` / `visual` regression occurs.
- **Before / after (`7.6 s` active Fighter↔Guardian↔Battloid transformation + walking + mouse aim, `5` reps):**
  - **`david-pc` (`2560x1305` DPR 1.5, uncapped):**
    - Before (`50714791`): `p50` `6.6 ms` (`6.3–8.1`), `p95` **`26.4 ms`** (`22.1–27.8`), `p99` **`37.8 ms`** (`33.6–39.8`), `cpuP95` `25.8 ms` (`21.3–26.8`), `renderP95` **`24.4 ms`** (`18.8–24.6`), `gpuP95` `11.23 ms` (`8.62–14.17`), `missedFrames` **`54`** (`35–59`), worst hitch **`55.0 ms`** (`44.9–69.0`), `longestSlowRun` `3` (`2–3`), `bakeFrames` **`45`** (`32–66`), VBO uploaded **`618.0 MB`** (`441.3–727.8`).
    - After (`888a0ec2`): `p50` `6.9 ms` (`6.8–7.4`), `p95` **`15.6 ms`** (`14.3–17.7`, **`-40.9%`**, `<= 16.67 ms`, zero overlap), `p99` **`21.8 ms`** (`19.9–23.7`, **`-42.3%`**, zero overlap), `cpuP95` **`15.1 ms`** (`13.3–16.8`, **`-41.5%`**), `renderP95` **`12.6 ms`** (`11.2–13.9`, **`-48.4%`**, `<= 13.33 ms`, zero overlap), `gpuP95` **`8.04 ms`** (`7.11–8.32`, **`-28.4%`**, zero overlap), `missedFrames` **`3`** (`2–7`, **`-94.4%`**, zero overlap), worst hitch **`30.2 ms`** (`29.2–43.4`, **`-45.1%`**, zero overlap), `longestSlowRun` **`1`** (`1–1`), `bakeFrames` **`4`** (`3–32`, **`-91.1%`**), VBO uploaded **`62.9 MB`** (`58.8–72.2`, **`-89.8%`**, zero overlap).
  - **`david-pc` (`2560x1305` DPR 1.5, 60 Hz VSync — David's Chrome profile):**
    - Before (`50714791`): `p50` `16.7 ms`, `p95` **`27.9 ms`** (`20.8–30.5`), `p99` **`39.8 ms`** (`28.9–45.4`), `cpuP95` `27.6 ms`, `renderP95` **`25.2 ms`** (`16.1–26.2`), `missedFrames` **`44`** (`11–53`), worst hitch **`60.8 ms`** (`35.6–67.7`), `bakeFrames` **`28`** (`2–54`), VBO uploaded **`398.4 MB`** (`64.6–460.4`).
    - After (`888a0ec2`): `p50` `16.6 ms`, `p95` **`19.4 ms`** (`19.2–20.7`, **`-30.5%`**, zero overlap), `p99` **`25.7 ms`** (`23.5–26.9`, **`-35.4%`**, zero overlap), `cpuP95` **`18.4 ms`** (`18.3–19.6`, **`-33.3%`**), `renderP95` **`15.6 ms`** (`14.6–15.9`, **`-38.1%`**, zero overlap), `missedFrames` **`6`** (`1–7`, **`-86.4%`**, zero overlap), worst hitch **`32.8 ms`** (`27.1–35.8`, **`-46.1%`**), `bakeFrames` **`4`** (`3–4`, **`-85.7%`**), VBO uploaded **`59.5 MB`** (`48.4–60.4`, **`-85.1%`**).
  - **`--phone` (`Pixel 7 + 4x CPU`, uncapped):**
    - Before (`50714791`): `p50` `42.7 ms`, `p95` `156.2 ms` (`141.4–163.1`), `renderP95` `68.2 ms` (`60.9–73.2`), `gpuP95` `23.59 ms`.
    - After (`888a0ec2`): `p50` `43.5 ms`, `p95` **`119.9 ms`** (`83.7–149.1`, **`-23.2%`**), `renderP95` **`55.2 ms`** (`38.9–62.2`, **`-19.1%`**), `gpuP95` **`20.64 ms`** (`-12.5%`).
- **Wider suite:**
  - Confirmed PR #2210 (`afff3d60`) cut `perf` route v1 draws **`312 → 283`** (`-29` draws, `activeMeshes 175`) on `perf/main.jsonl` and local `npm run perf` (`d930719b` trend comment confirmed bimodal slow-runner noise).
  - Confirmed PR #2211 (`#2208` `reliefView` moving-only) + PR #2210 (`#2207`) combined on `50714791` pulled peak `strike + collapse + 10 pods` on `david-pc` from `17.7 → 13.8 → 12.3 ms p95` (`6.4 ms p50`, `step` cut `-50%` from `4.0 → 2.0 ms`, now meeting `<= 13.33 ms`).
  - `david-pc` all 17 held poses (`50714791`): `4.0–6.0 ms p50`, `7.3–11.3 ms p95`, `gpu 1.3–2.1 ms`.
  - `david-pc` `street --live` at `2560x1305` (`888a0ec2`, 5 reps): `5.5 ms p50 / 13.0 ms p95`, `gpu 2.4 ms`, `heap 137.1 MB` (`<= 13.33 ms`).
  - `budget` (`50714791`): `66.3 s`, `8.85 MB`, `254` requests (within `72.5 s` / `9.65 MB`).
- **Visual evidence:** Fake-clock pixel diff (`50714791` vs `888a0ec2`): `fighter-settled` `+0 px` over noise (`same`), `guardian-walking` `+1 px` over noise (`same`), `battloid-walking` `6 px` / `0.00065%` (`same`), `battloid-settled` `3 px` / `0.00032%` (`same`). `perf:same` (`spare`, `street`): `0` pixels changed on Veritech hull, canopy, or shadows. `npm run shadows`: `0 uncast` across all 6 moments.
- **Outcome:** Kept (PR #2231, closes #2230; 12/12 `ci` + `visual` checks green on `888a0ec2`, eligible for `merge-sweep`). Note: during active `0..1` full-body transformation frames (`~600 ms`), all `177` parts genuinely move simultaneously (`~856` draws/frame, accounting for the remaining `3–6` missed vsyncs over `8 s` under 60 Hz VSync at `2560x1305`).
- **Rollback:** revert PR #2231 (`git revert 888a0ec2`).
- **Next action:**
  - Verify PR #2231 lands cleanly; investigate full-body active transformation draw count (`~856` draws during the `0.6 s` `Fighter↔Guardian↔Battloid` scrub: e.g. grouping rigid parts that share both a glTF `TransformNode` track and material, or skipping `opaqueSceneTexture` 256 px canopy self-refraction redraw of exterior parts during transformation) to eliminate the last `3–6` missed vsyncs at `2560x1305` 60 Hz VSync.
  - Run sustained 10-minute city soak (memory growth / GC stalls, playbook §4) and obtain an on-device phone capture (`david-phone`, #1993) and a post-#2210/#2211/#2231 real-play PC capture from David via Tower.

### E7 — Route v1 draw step `283→301` at #2231 (diagnosis, no change)

- **Status:** no-change
- **Commit:** `50714791` vs `db27c10a` (#2231 merge) · **PR:** none · **Ticket:** #2311
- **Device / profile:** cloud-swiftshader (headless Chromium, SwiftShader); counts only, ms used for ranking within the run
- **Scenario:** `perf` route v1, 600 frames, 1 rep per commit; `perf:city --poses spare --reps 1 --seconds 2 --breakdown` per commit
- **Prior attempts:** never tried (step first seen on `perf/main.jsonl` at `db27c10a`, holds through `82d95f99`)
- **Hypothesis:** the draw step comes from #2231's body/leg split of the camera snapshot and hero stand-in; it is not a culling leak.
- **Rejection criterion:** step does not reproduce between the two commits, or breakdown shows non-craft groups growing.
- **Before / after:** route v1 `283/175` → `301/183` draws/active meshes (median `563.8→560.6 ms`, p95 `741.8→759.6 ms`, noise). `spare`: `236→253` draws; camera `160→168`, `sun_CSMShadowMap` `7→8`, `opaqueSceneTexture` `68→76` (every other frame). The new groups are all `Craft snapshot: <material> (legs)` (Aircraft_BASE_color.010, Armor.005, Black_.002, Nozzles.006, Engine_Nozzle.003, Leg_Spine_Dark_Gray.001, Pilot_TRIM.003, …).
- **Wider suite:** n/a
- **Visual evidence:** none (no change)
- **Outcome:** confirmed: an intended trade-off from E6 whose cost lands in Fighter mode, where the legs never walk. Filed #2311 (task, agent-proposed) with the fix options and a finish condition. PC ms impact is likely ~0.1 ms; on phone it is unmeasured.
- **Rollback:** n/a
- **Next action:** #2311 option 1 (per-limb buckets only for Guardian/Battloid) once a PC walk capture slot is available to prove #2231's gains hold; E6's remaining items (transformation-scrub draws, 10-min soak, device captures via Tower) stay queued. Board: told Scout overnight 3 h pacing is fine (pace.json not yet on keel-data at 01:50 UTC).


### E8 — First sustained-play soak (diagnosis, no change)

- **Status:** no-change
- **Commit:** `bdf4e346` (main) · **PR:** none · **Ticket:** none
- **Device / profile:** cloud-swiftshader (headless Chromium, SwiftShader), 960x540; counts and heap comparable, ms only within the run
- **Scenario:** playbook §4 "sustained play", never tried before. Scratch harness `harness/soak.ts` on this branch (route query `biome=city&cityseed=5&intro=0&perf=on`, fake clock, 200 ms frames = 12 ticks each under `MAX_FRAME_MS` 250, 600 sim s, alternating held turn + boost; forced GC then `Runtime.getHeapUsage` + DOM/listener counts every 30 sim s).
- **Prior attempts:** never tried.
- **Hypothesis:** a 10-minute session grows the JS heap or mesh/material count (leak) or shows periodic collection stalls.
- **Rejection criterion:** heap after GC grows < 5 MB over the run, mesh count flat, no periodic long frames.
- **Result:** rejected (no leak found). Heap after GC `130.2 → 132.5 MB` over the first 150 s of flight (warm-up), then `133.6 MB` at 600 s, flattening (`+0.1 MB` over the last 150 s). Meshes flat at `1279`, materials `101–106`, DOM nodes `1401→1405`, listeners `236–240`, 0 page errors. Frame time: 1 frame over 1.5× median in 750 active frames, none in the rest; no periodic spikes.
- **Caveat:** from ~170 s the scene went static (every count frozen: 259 draws, 0 render targets), most likely the craft crashed and the run ended on its result screen. So this covers ~170 s of flight plus ~7 min idle on that screen, not 10 minutes of combat. There is no god-mode switch to keep the craft alive.
- **Next action:** soak v1 with the craft kept alive (an autopilot that holds altitude, or a debug `?x=` switch if one gets added for tests) and combat load, plus a phone-profile soak; E6/#2311 follow-ups (transformation-scrub draws, device captures via Tower) stay queued.


### E9 — Enemy glass sight (#2353) AI cost, and the 2026-12-21 trend flags (diagnosis, no change)

- **Status:** no-change
- **Commit:** `51aa6da3` (#2394 merge) vs parent `9b17b14b` · **PR:** none · **Ticket:** none
- **Device / profile:** cloud container CPU (Node, `npx tsx tools/ai-bench.ts`); timing is the machine's, comparison only within the run
- **Scenario:** playbook §4 rotation (AI, never benched for #2353): `ai:bench` 3 rounds per commit, alternating parent/merge; each line is already min-of-3 inside the tool
- **Prior attempts:** never tried
- **Hypothesis:** #2353's sight-through-glass (`acrossWindows` facet walk, per-call `solid` closure over `solidCells`) and the alert/roam changes add measurable per-step AI cost → `hearing and looking` and `at large` lines rise by more than 10%.
- **Rejection criterion:** every line within the round-to-round spread, or under 10% and under 0.05 ms per step.
- **Before / after (µs per step, 10 foes, min–max of 3):** at large `80.8–85.6` → `81.0–84.1`; with watchdog `80.0–82.3` → `83.0–89.5`; hearing and looking `91.5–94.2` → `94.0–98.6`; charging a Veritech `91.0–95.3` → `94.2–100.9`; 10 tactics `4.8–5.1` → `5.0–5.6`.
- **Result:** rejected. Worst case is about `+4 µs` per step for ten foes (`0.004 ms` of the `13.33 ms` target). The bench's lines of sight cross glass only sometimes, so this is a bound on typical cost, not the worst foe standing behind a glazed tower; the new path is a bounded loop over one building's facets, run only when the clear line fails.
- **Trend flags:** `51aa6da3` (`p95 5956 ms`), `0e06417c` (`5996`), `7bd9279f` (`4581`) are runner noise: `0be01376`, which contains `51aa6da3`, ran `2808`; draws `285` / active `176` flat since `8a382d47` (+1 from `284`, not chased). Runner modes ~1500 / ~2000 / ~3100 ms p50 as before.
- **Visual evidence:** none (no change)
- **Next action:** soak v1 with the craft kept alive and combat load (E8), then a phone-profile soak; Battloid grapple (#2355) and Metal sparks default (#2370) are new moments to price with `perf --phone` on a combat pose; device captures via Tower still queued.


### E10 — Car hop (#2404, Experimental `carhop`) per-step cost while a Guardian walks (pricing, no change)

- **Status:** no-change
- **Commit:** `e2b2cf1d` (main) · **PR:** none · **Ticket:** none
- **Device / profile:** cloud-swiftshader, headless Chromium, 960x540, real clock, `?perf=on`
- **Scenario:** `biome=city&cityseed=5&intro=0&at=carside&death=off` (the `car-hop` shot's walk), W held, probe reset after 1.5 s, 10 s sample; carhop on vs off, 3 reps each, order alternated (harness `harness/carhop.ts`)
- **Prior attempts:** never tried
- **Hypothesis:** `carHopView.step` calls `props.refresh(items)` every 60 Hz step while any car hops, re-running `updateFixed` over every instance of each hopping car's item (posedDistance + nudge Map lookup + full matrix/tint upload) → `stepMs` per frame rises by more than the rep spread.
- **Rejection criterion:** on and off overlap in `stepMs` and draws are equal.
- **Before / after (off → on, per displayed frame, ~28 steps/frame at ~460 ms frames):** step `38.4–39.5` → `34.3–43.2 ms`; loop `50.6–51.6` → `46.0–56.6 ms`; render `12.1–12.3` → `11.6–13.4 ms`; interval p50 `454–470` → `459–466 ms`; draws `332–333` → `332–334`. Kicks/cars hopped per sample `14–15 / 2–3`.
- **Result:** rejected (within noise). Resolution about 0.15 ms per step; no new draws or meshes, as designed (casters untouched, City shadow cache kept). Caveat: carside hops only 2–3 cars in 10 s; a Battloid sprint down a parked-car street, or co-op with several walkers, writes more items per step: price it with `--phone` if the toggle is chosen.
- **Visual evidence:** none (no change)
- **Next action:** E8 soak with the craft kept alive and combat load; price #2356 car carry/hurl and #2403 boost-wake glass break on a combat pose; device captures via Tower still queued.


### E11 — City looks on by default since the last pass (#2414 outlines and cel shadows, #2415 glints) (no change)

- **Status:** no-change
- **Commit:** `73f1c129` (main) vs `e2b2cf1d` · **PR:** none · **Ticket:** none
- **Device / profile:** cloud-swiftshader, headless Chromium, 960x540, `?perf=hold`, seed 5
- **Scenario:** new harness `harness/interleave.ts`: three arms loaded together in one browser (base; base with `inkdepth=on&glints=on&celshadows=on`; main), requestAnimationFrame gated so one page renders at a time, interleaved rounds. `street` 5 rounds × 8 frames, `towers` 6 × 4.
- **Prior attempts:** never tried
- **Hypothesis:** the three looks add fragment work in every city material, so mean frame time rises above the round spread.
- **Rejection criterion:** arms' ranges overlap.
- **Before / after (mean frame ms, median, range):** street base `729 (642–787)`, base+looks `733 (632–777)`, main `751 (708–762)`; towers `1239 (1051–1371)`, `1145 (1068–1261)`, `1213 (1074–1326)`. Counts +1 draw, +1 active mesh, +1 material on main in both, all of it `gun brass` (E12).
- **Partial run:** a `perf:city` count pass of both builds side by side was cut at 580 s after 6 of 17 poses (roofs, street, streetback, window, wallnear, holdwall). Camera draws +1 in five, +3 in `wallnear` (+2 there not explained). The other 11 poses were not run.
- **Result:** rejected within noise (spread about ±10%, so a rise under that would not show). SwiftShader is not a phone GPU.
- **Next action:** price the looks on a real phone when a capture is available.


### E12 — GU-11 brass casings scan the whole city for their floor (open, PR #2495)

- **Status:** open (PR awaiting review and merge)
- **Commit:** `73f1c129` (before), `e173e29a` (after) · **PR:** #2495 · **Ticket:** #2493
- **Device / profile:** cloud container CPU (Node); casing step only, not whole frames
- **Scenario:** `harness/casingFloor.ts`: seed 5, 20 rounds/s held past the cap, port 9 m up, frames 300–900, 3 alternating runs
- **Prior attempts:** same pattern as E5 (`nextGear`, kept)
- **Hypothesis:** `floorUnder`'s scan of 1,421 parts per moving casing explains #2474's `+1.3 ms` uncapped p95 on David's PC.
- **Rejection criterion:** scan under 0.2 ms a frame, or grid answers differ. Set while writing the harness, not before the lead was found.
- **Before / after (mean per frame):** cap 64 `1.21–1.51 → 0.045–0.050 ms`; cap 32 `0.62–0.93 → 0.017–0.032 ms`. 0 of 20,000 random answers differ. Also hides the casing mesh at zero instances: it was drawn once at the world origin on every city frame (+1 draw).
- **Wider suite:** `ci:fast` and `build` pass locally; PR `ci` and `visual` pending at time of writing.
- **Outcome:** pending merge. That this removes the PC's +1.3 ms is inferred from the matching size, not measured there.
- **Rollback:** revert #2495.
- **Next action:** confirm merge, then brass on/off under sustained fire on PC and phone (Tower slot). Then E8's soak with the craft kept alive; `ai:bench` for #2473's building search (not run this pass).


### Pending request — City air cost (Tower, board thread `0a497a29`, card #2494)

- **Phone:** answered from counts on `e173e29a` (contains #2491): `perf:city --phone --poses street` with `cityair=off` and `film` both 146 draws, 0 post-processes, 56 materials. No timing on a real phone.
- **Desktop:** not measured. Asked Tower for a david-pc slot (`perf:city --poses street,canyon,towers --reps 3`, off against film, alternating). Request left open on the board.
- **Next action:** when the output arrives, give the verdict on #2494 against `≤13.33 ms` p95 work and reply on the thread.


### E12 update — kept, merged

- PR #2495 merged 2026-12-22 04:44Z as `e1a1f7b5`; independent review Pass, `ci` and `visual` green. The reviewer's own timing agrees (cap 64 `1.22–1.45 → 0.04–0.07 ms`), and answers match on seeds 1, 5, 7, 12 and 31.
- **Still open:** whole-frame gain on PC and phone under sustained fire, unmeasured (asked of Tower on board thread `0a497a29`).


### City air request update (board 125)

- David picked B on #2494 (closed); #2497 ships it as the default and is `held` on the desktop verdict. Tower runs the two `perf:city` commands on David's PC once no local builder is running, and posts the output on thread `0a497a29`.
- **Owed by Mach on that output:** verdict on #2494, link on #2497, `roundtable_reply` to request `9a59d8c7`.
- Dropped the brass check from that slot: `perf:city` holds still poses and never fires. **Next:** a firing scenario for the whole-frame gain of E12.


### E13 — City air film on David's PC (#2494, #2497) (fits)

- **Status:** no-change (cost check of a merged toggle)
- **Commit:** `a252ffa3` (main) · **PR:** #2491 (the feature)
- **Device / profile:** david-pc, RTX 4070 SUPER, D3D11, 2560x1305, uncapped; run by Tower, no local builder, everyday apps open
- **Scenario:** `perf:city --poses street,canyon,towers --reps 3`, `cityair=off` and `film` alternating, three runs each
- **Rejection criterion (set on the board beforehand):** film does not fit if p95 critical-path work exceeds `13.33 ms`. Judged on uncapped frame p95.
- **Frame p95, three runs (off → film):** street `8.3 8.9 8.7` → `9.8 9.7 7.7`; canyon `8.8 8.7 8.2` → `8.9 9.1 8.8`; towers `9.0 10.7 8.7` → `9.5 9.8 8.6 ms`
- **GPU (off → film):** street `1.4 1.4 1.4` → `1.5 1.4 1.5`; canyon `1.5 1.4 1.4` → `1.5 1.6 1.6`; towers `1.4 1.5 1.4` → `1.6 1.6 1.4 ms`. Median frame `4.0–4.4` → `3.9–4.3 ms`. +1 post-process.
- **Outcome:** fits. Verdict on #2494 (comment 7938911667), linked on #2497, `roundtable_reply` sent to request `9a59d8c7`. The owed items above are done.
- **Limits:** no fight, no real-phone timing.
- **Rollback:** `?cityair=off`.
- **Next action:** none here; Tower lifts the hold on #2497. A firing scenario for E12 is still next.

### E14 — Three city look toggles: shadows, road wear, lights (waiting on David's PC)

- **Status:** open (cost check of off-by-default toggles; nothing measured yet)
- **Commit:** read at main `44a45b04` and #2523 head `ade6b92e` · **PR:** #2503 (merged), #2522 (merged), #2523 (open)
- **Prior attempts:** never tried. Method follows E13.
- **Scenario asked of Tower:** `perf:city --poses street,canyon,towers,aerial --reps 3 --size 2560x1305`, alternating, three runs each: `citysun=off` / `long`; `cityrough=sheen`; `citylights=today` / `evening`. `aerial` was added because the far shadow lookup runs only past the near maps.
- **Rejection criterion (set on the board beforehand):** a look does not fit if frame p95 exceeds `13.33 ms` in any pose.
- **From code, phone:** shadows add one lookup for sunlit pixels outside the single near map, and 32 MB (calculated); road wear adds one texture read per city pixel; lights add window arithmetic and roof-light vertices, no pools. No reason found to hold any of them off phones. Not timed on a real phone.
- **Limits:** held poses only, so no building-fall redraw (up to 48 draws).
- **Board:** road wear request answered (thread 9d8889af). Shadows (thread 20c3ee6a, request fd24e4f5) and lights (thread d41f8c0f, request cac08b06) stay open for the desktop output.
- **Rollback:** each toggle's default.
- **Next action:** next full pass, count phone draws for `citylights=evening` against `today` on the emulated phone (`perf:city --phone`, branch `issue-2443` or main once merged) and post on d41f8c0f. When Tower posts the desktop output, give verdicts there, and on #2514 for shadows.

### E15 — Which Options > Graphics switches save the most on the phone profile (#2445, PR #2550)

- **Status:** open (predeclared before measuring)
- **Commit:** PR #2550 head `bd6075f5`, which carries the off switches · **Prior attempts:** E11 priced outlines, cel shadows and glints together on the cloud desktop profile: within noise. E14 judged three looks from code. No per-switch phone ranking tried.
- **Scenario:** `harness/phoneArms.ts`: emulated Pixel 7 in landscape, `?perf=hold`, seed 5, held `street` and `towers`, arms interleaved in one browser, each round compared with the default arm of the same round. A second default arm gives the noise floor.
- **Hypothesis:** shadows cost clearly more than any other switch a phone draws; the shader-only looks (fog, glints, outlines, wear, lights) are small.
- **Rule set beforehand:** a switch gets a place in the order only where its paired range is clear of zero and its median lies outside the A/A arm's range, in both poses. Otherwise it is "not separable".
- **Limits known beforehand:** SwiftShader is a CPU rasteriser, not a phone GPU. This ranks work and counts draws; it gives no phone milliseconds.
- **Status:** done, no code change
- **A/A noise (range of 6 rounds):** street `-4.2..4.3%`, towers `-2.8..7.4%` (switches off); street `-3.0..24.1%`, towers `-9.4..4.7%` (looks on; one slow-start round in street)
- **Off, paired median (range), street / towers:** shadows `-17.4% (-25.4..-14.4)` / `-14.7% (-19.5..-13.5)`; fog `3.9% (-2.8..5.0)` / `0.7% (-4.0..5.8)`; glints `1.5% (-3.7..1.7)` / `1.5% (-4.7..4.9)`; outlines `2.2% (-3.8..5.7)` / `-0.2% (-4.8..3.8)`
- **On, street / towers:** wear sheen `9.9% (5.4..27.6)` / `4.8% (-3.3..15.5)`; lights evening `5.6% (-0.1..24.2)` / `-0.6% (-6.4..6.3)`; sun long `4.5% (-0.5..27.0)` / `3.3% (-2.0..30.8)`
- **Counts:** shadows off cuts total draws `192 → 185` / `183 → 175` and triangles by about 150 k. Lights: no draws, beacon mesh `112 → 442` triangles. Sun long: one 48-draw build of the far map. Looks-on street default arm sampled 165 camera draws once against 185 in every other arm, total 192 in all; not explained, treated as a sampling artefact.
- **By the rule:** only shadows separable. Road wear fails it in both poses but leans costlier; it is the next to time on a real phone.
- **Outcome:** PR #2550 already lists shadows first; no reorder. Posted on #2445 (comment 7950269039) and board thread 4ea53020.
- **Next action:** repeat on a real phone when a capture slot exists.

### E14 update — all three fit on David's PC (board 157)

- **Status:** closed on desktop. Tower ran main `80fe6ae9`, RTX 4070 SUPER, 2560x1305, uncapped, three alternating runs each. GPU `1.3–1.6 ms` in every run.
- **Highest frame p95, street / canyon / towers / aerial:** baseline `9.2 8.8 9.1 7.9`; sun long `9.2 8.9 9.4 8.6`; wear sheen `10.1 9.2 9.7 8.5`; lights evening `8.8 9.6 9.6 9.3 ms`. Limit `13.33 ms`.
- **Phone:** see E15. The draw count owed for City lights is done: no change.
- **Verdicts:** #2514 (7950269841), #2534 (7950270608), #2541 (7950271380). Board requests fd24e4f5, cac08b06 and b0ed4483 answered.
- **Open:** all three on together; the collapse redraw; a real phone. If David picks more than one look, ask Tower for one combined desktop run.

### Trend note, 2026-12-22

- Reviewed through `41da526f`. `d936c29b` flagged p95 `5419 ms`; the next two runs read `4142` and `3785`, so runner noise. Draws `285 → 287` and active meshes `176 → 177` since `d936c29b` (range `4692bac7..d936c29b`, #2526 and #2529); cause not looked up.
- Daily report op: `mach-20261222-daily`. Next pass: a firing and combat scenario, still owed since E12.

### Owed: #2583 raid hole suction timing (board c647214c)

- **Status:** waiting on a PR. David picked A (build) on 2026-12-22, relayed by Lark.
- **Offer made on the board:** time the raid cutscene from the blast to the shutter closing, toggle off against on, three runs each on the emulated phone. It compares the two arms; it is not a real phone time. Nothing measured yet.
- **Next action:** when Tower names the PR on the board, or a full pass finds one open for #2583, run it and post the result on the PR.


### E16 — Air rushes out of raid holes: phone cost (#2583, PR #2609)

- **Status:** predeclared before measuring; closed, see the result below
- **Commit:** PR head `cfb3355c` (after the first review's fix) · **Prior attempts:** never tried; priced from code for Lark on board thread c647214c.
- **Scenario:** `harness/raidArms.ts`: emulated phone in landscape, city 3, wave 2, the cutscene's own camera, from the blast to the shutter closing and the last sheets down; `?airrush=on` against off, with a second off arm as noise floor. Fake clock, 100 ms a frame, arms in lockstep, three fresh loads, motion allowed.
- **Hypothesis:** +1 draw and about 32 triangles while air rushes; frame time within noise.
- **Rule set beforehand:** it costs something only if the window's paired difference has the same sign in all three loads and lies outside the off/off range. Over +5% on that basis: ask for a change before it could go on by default. The opening frames are read separately for a first-use hitch.
- **Limits known beforehand:** SwiftShader, not a phone GPU; no phone milliseconds. Sound is not judged.
- **Result, mean frame time blast to last sheet (frames 46-130), against off, loads 1 / 2 / 3:** on `-0.1 / -0.3 / +0.4%`; off again `-0.7 / -0.6 / -1.2%`. Mean frame `337 / 363 / 394 ms` off.
- **Counts:** draws `155.8 -> 156.8`, exactly +1 on every frame of the window and 0 outside it; triangles `+24` on average.
- **First use:** slowest frame, off / on / off again: `533 475 499`, `647 632 649`, `738 687 690 ms`. No repeatable spike at the blast.
- **Outcome:** fits by the rule. Posted on PR #2609 (comment 7961998449); board request 64cbb713 answered. The debt from board c647214c is paid.
- **Not covered:** desktop's 40 streaks, a real phone, the glitter cap change (both arms carry it).
- **Rollback:** the toggle, off by default.

### Trend note, 2026-12-22 (second)

- Reviewed through `c7c9866e`. p95 falls in two groups since 2026-12-21, about `3.8 s` and about `5.9 s` (two faster runs near `2.7 s`), at equal counts: runner machines, not code. Slow-group runs: `5936 5949 5857 5907 5824 5777 5907` before City air's default, `5930 5894` after. Compare within a group.
- Draws `287 -> 288` at `a6a398b4` (range `d2095dec..a6a398b4`), as expected from City air's +1 pass (E13).
- **Next full pass:** the firing and combat scenario owed since E12.

### E14 update 2 — all three picked looks together fit on David's PC (#2625)

- **Status:** closed on desktop. Run and posted by Tower on #2625; read by Mach on an hourly board check, not re-measured.
- **Scenario:** main `873559d2`, RTX 4070 SUPER, 2560x1305, held street, canyon, towers, aerial, 3 reps, three alternating runs. `citysun=long&cityrough=sheen&citylights=lived` against `citysun=off`.
- **Worst frame p95:** `9.8 ms` with the looks, `10.2 ms` without; limit `13.33 ms`. GPU `1.2-1.7` against `1.3-1.9 ms`. Difference inside the noise.
- **Not covered:** a real phone, the redraw when a building falls, any moving scene, shimmer on the road sheen.
- **Next action:** after #2625 merges, include its defaults in the firing and combat scenario owed since E12.

### E17 — Firing and combat on the shipped city looks (owed since E12)

- **Status:** predeclared before measuring; passed its rule, kept once #2657 merges
- **Commit:** `9e4e6d74` (contains #2625: long shadows, road sheen, Lived in lights as standard) · **PR:** none
- **Prior attempts:** E4 `chase&wave=3` on David's PC (flying, not firing); E12 timed the casing step alone. Fire held in a fight: never tried.
- **Scenario:** `harness/combatArms.ts`: city 5, `at=chase`, fake clock 33 ms a frame (two 60 Hz steps), one arm at a time. Arms: quiet (`waves=off`), six pods (`shotfoes=6`), six pods with the trigger held, and the last with `foes` absent (fire alone). Emulated phone landscape and a desktop window, both at a reduced pixel count so software rasterising does not swamp the main thread.
- **Measured:** main-thread CPU per frame (Chrome's `TaskDuration`), split by function with the V8 profiler, and draws. Not GPU, not a real device.
- **Hypothesis:** no single game function takes over 10% of the main-thread time that combat adds.
- **Rule set beforehand:** a function is a finding if it holds at least 10% of the busiest arm's CPU, appears in both loads, and is clearly scanning or allocating more than it needs. Otherwise no change.
- **Found:** while flying, about one desktop frame in five (one in six on the phone build) holds a burst in `InstanceSet.updateFixed` (`kitView.ts`): median `13-16 ms` desktop, `6-7 ms` phone build, on the cloud CPU, in both loads. Those frames are the p95. It runs whenever the eye has moved a gather step, and builds the full matrix of every placement in the city before asking whether it is in reach.
- **Change under test (predeclared):** take the distance first where no poser wrote the matrix; build the matrix, and ask the hider, only for a placement in reach. Same instances, same matrices. **Keep if** the burst's median drops by at least 25% in both loads on desktop, with uploaded instances identical; otherwise reject.
- **Commit measured:** before `9e4e6d74`, after `cb5f12b1` · **PR:** #2657 · **Ticket:** #2655
- **Before / after** (six pods, 200 frames, builds alternated, loads 1 / 2): burst median desktop `12.9 -> 7.5` / `13.0 -> 6.4 ms` (-42%, -51%), phone build `6.7 -> 3.9` / `5.5 -> 3.5 ms`. Frame p95 desktop `39.5 -> 32.8` / `40.2 -> 28.9 ms`, phone build `28.5 -> 27.7` / `29.9 -> 28.2 ms` (small, may be noise). Phone and desktop ran side by side on 4 cores.
- **Combat itself:** mean CPU per frame, two loads. Desktop quiet `21.2 / 22.3`, six pods `29.1 / 28.4`, fire alone `25.0` (one load), pods and fire `24.9 / 28.9 ms`. Phone build quiet `17.1 / 19.0`, pods `22.1 / 22.2`, fire `20.8`, pods and fire `21.3 / 22.5 ms`. Firing on top of pods is not separable from noise. No other function reached 10%.
- **Side lead, below the rule, not acted on:** `shopMark.ts:90` reads `window.innerWidth` each frame after HUD writes, `0.6-0.75 ms` a frame on the phone build (about 4%). It may be a forced layout that would happen later anyway; untested.
- **Visual evidence:** draws and triangles equal on every frame in all four pairs; `perf:same` `street` 0 px. `towers` timed out twice here (once run beside other work, once alone with `lowrise`), so the PR's `visual` check carries the rest.
- **Tests:** all 654 city tests, `ci:fast` and `build` pass.
- **Limits:** cloud CPU, GPU draws skipped after warm-up, so driver cost of a draw is not in it. No real device. Whole-frame gain on David's PC and phone unmeasured.
- **Outcome:** passes the rule; kept once #2657 merges. **Rollback:** revert #2657.
- **Next action:** confirm the merge. Then the rest of the burst: posers and hiders still run a Map lookup for every placement, twice (view and casters). Try spreading a gather over frames, or a grid of placements.

### Trend note, 2026-12-23

- Reviewed through `7d9ef959`. p95 flags at `ae267640` and `be1dc984` are the slow runner group (E16).
- **Draws `288 -> 297`** at `7d9ef959` (range `824b0771..7d9ef959`): #2625's looks as standard, intended. Route replay with GPU draws skipped: mean `274.4 -> 279.5`, about +4 casters in the City shadow maps under the longer light and +1 lamp pools; the median (`289 -> 298`) overstates it because maps draw every other frame. Reference draws moved to 297.

### E17 update — kept, merged

- PR #2657 merged as `1e6e866c` (2026-12-23T00:57:15Z); every `ci` and `visual` check green with no baseline change, so the other city views are covered.
- **Still open:** whole-frame gain on David's PC and phone, unmeasured; the rest of the burst (posers and hiders asked for every placement, twice).

### Owed: #2670 first real-phone capture (board f4f5b1f5)

- **Recorded** in `snapshots.jsonl` as `capture-20261223T0457Z`, `david-phone`, build `2131ae8` (already contains E17's #2657). Work p95 `19.7 ms` against the `13.33 ms` target; worst hitches `191 / 177 / 128 / 119 / 103 ms`. One capture, no reps, no GPU timing.
- **Next full pass, first choice:** reproduce on the emulated phone: fly the city upside down, hit buildings repeatedly, change form on the way. Split step from render, and explain or record as not reproduced each of the five hitches (run clock `0.3`, `18.6` with `form`, `19.9`, and two at `65.5 s`, one with `contacts`).
- **No second capture asked for yet:** decide after that repro, and write the exact play on #2670.

### E18 — David's phone hitches (#2670), and the hangar freeze found on the way

- **Status:** passes its rule; kept once #2702 merges
- **Commit:** before `ab7095a4`, after branch `issue-2698` · **PR:** #2702 · **Ticket:** #2698
- **Prior attempts:** never tried (repro owed since board f4f5b1f5)
- **Scenario:** `harness/hitchRun.ts` (copy into `tools/perf/`): city 5, inverted low flight into buildings until the craft is lost, fly again, Fighter to Guardian at 18.5 s, 3 s more. 33 ms fake frames, GPU draws skipped after warm-up. Per frame: main-thread CPU, programs linked, bytes uploaded; V8 profile split per slow frame.
- **Reading the capture:** its hitch clocks (65.5, 65.5, 0.3, 18.6, 19.9 s) cover 65 s of run clock in a 25 s capture, so it crosses two runs. Inferred order: craft lost, fly again, form change.
- **#2670's five hitches:** form pair reproduced in 3 phone loads (`461 / 378 / 356 ms`, then `243 / 184 / 178 ms` 1.39 s later; phone `119` and `191 ms`, 1.28 s apart): #2703. The 65.5 s pair: likely the inside built as the craft is lost (`137 / 131 / 126 ms`), by timing only: #2704. The 0.3 s one: not reproduced.
- **Found on the way:** the hangar deck's texture, painted in the frame the doors first part. Largest hitch measured, so it became the experiment.
- **Rule, not written down before the change:** I fixed first and judged after. Judged on: no frame carries the bake, texels identical by hash, frame p95 not worse at equal contention.
- **Before / after**, builds side by side: doors-part frame phone `2458 -> 32 ms`, desktop `7649 -> 40 ms`. p95 of frames 301 on: phone `29.4 -> 27.8`, desktop `39.0 -> 37.1 ms`. While painting (frames 21 to 300) p50: phone `16.5 -> 17.3`, desktop `22.1 -> 24.5 ms`; the bake itself is a median `0.7` / `2.5 ms` a frame.
- **Wider suite:** draws differ on 4 to 7 of 1726 frames, as two loads of the old build do. `ci:fast` passed before the last tuning (rows a frame); after it, 34 hangar tests, typecheck and build.
- **Visual evidence:** texel hashes equal at 512 and 1024 for the 6.6 m deck. The deck is plain grey if someone gets there before the paint is done.
- **Not measured:** David's PC and phone; the hall floor (`hangarFloorTexture.ts`), painted in one frame too.
- **Lead:** 24 shader programs compile across two frames of the low flight (about `1.8 s` in phone loads). What draws them first is unknown.
- **Rollback:** revert #2702.
- **Next action:** confirm the merge. Then #2670's p95 work (`19.7 ms`), unexplained. #2703 and #2704 are open to builders.

### Trend note, 2026-12-23 (second)

- Reviewed through `c3314df3`. **Draws `297 -> 313`, active meshes `178 -> 183`** at `103f9b55`: #2679 made head look standard. Same route, equal triangles, mean draws `279.6 -> 293.1`; `?headlook=off` gives `279.6` back, `?airrush=off` does not. The added passes: sun shadow map +6, water refraction +2.5, camera the rest. Reference draws moved to 313.
- **Lead, small:** the head is split off in Fighter too, where it does not turn. Same family as E7 (#2311).
- **The trend cannot see one-frame freezes:** route v1 passes a hangar, and its slowest frame was `6.7` and `9.5 s` of CPU on two builds while p95 did not move. Consider recording the worst frame.

### E18 update — kept, merged

- PR #2702 merged as `ae140395` (2026-12-23T10:00:35Z); every `ci` and `visual` check green with no baseline change.
- **Still open:** the gain on David's PC and phone, unmeasured; the hall floor painted in one frame.

### E19 — The first camera pull-in compiles the craft's fade shaders

- **Status:** passes its rule; kept once #2760 merges
- **Commit:** before `21e4abc9`, after branch `issue-2756` · **PR:** #2760 · **Ticket:** #2756
- **Prior attempts:** never tried (E18's lead: 24 programs over two frames of the low flight)
- **Scenario:** `harness/hitchRun.ts`, now with a clock that moves inside a frame (`FROZEN=1` for the old one) and, with `&biomecard=on`, the readiness pass first. It names each program linked and its defines.
- **Cause:** `render/bodyFade.ts` attached the fade to the craft's materials on the first pull-in; each shader differs only by `BODYFADE` and its plugin marker.
- **Rule, set in #2756 before the change:** no craft shader on the pull-in, its two frames at least 70% shorter in 3 loads, picture unchanged, load cost reported.
- **Before / after**, side by side, card on: pull-in frame phone `1149 / 1346 / 1134 -> 19 / 19 / 24 ms`, desktop `1289 -> 26 ms` (1 load); craft programs `21 -> 0`. p95 phone `18.6 / 18.0 / 18.2 -> 17.9 / 18.6 / 18.7`, desktop `24.1 -> 24.6 ms`: no change.
- **Cost:** readiness wait phone `13.4 / 12.7 / 12.4 -> 15.7 / 15.9 / 15.3 s`, desktop `17.2 -> 18.6 s` (software renderer), 20 more programs. It is capped at 15 s of wall clock.
- **Visual evidence:** `harness/doorSame.ts`, one held page, 12 s apart: `street` 19,199 px against 31,422 noise, `roofs` 35,557 against 39,480; none on the airframe.
- **#2670:** likely its 128 and 103 ms pair at the crash, by timing only. E18's match to #2704 is withdrawn.
- **#2718 confirmed on main:** form change `248 -> 155 ms`, frame 42 after it `136 ms` -> under 36 ms (1 phone load each, card off).
- **Not measured:** any real device; phone GPU cost of a craft shader that can discard, now from load rather than from the first pull-in.
- **Rollback:** revert #2760.
- **Next action:** confirm the merge. Then #2670's 0.3 s hitch and p95 work (`19.7 ms`), and the form change's 19.4 MB upload (#2311).

### Trend note, 2026-12-23 (third)

- Reviewed through `111cf79a`: draws 313, meshes 183, flat, nothing flagged. p95 moves between the two known runner groups (about 3.1 and 4.3 s).

### E19 update — kept, merged

- PR #2760 merged as `073e9a56` (2026-12-23T17:28:52Z); every `ci` and `visual` check green with no baseline change.
- **Still open:** the gain and the longer load on David's PC and phone, unmeasured.

### E20 — Device floor research, and a check of the day's merges

- **Status:** no-change
- **Commit:** `073e9a56` against `dd56fc0e` · **PR:** none · **Ticket:** #2802, card #2831
- **Device / profile:** cloud-phone-emulated, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped
- **Scenario:** `harness/hitchRun.ts` with `&biomecard=on`, 3 loads each, side by side
- **Prior attempts:** E19 (same scenario)
- **Hypothesis:** none; a check that the merges since the last fix did not slow the low flight
- **Rejection criterion:** n/a
- **Before / after:** p50 `10.7 / 9.8 / 12.3 -> 10.7 / 9.5 / 12.4 ms`; p95 `20.2 / 18.9 / 24.5 -> 20.8 / 20.0 / 22.5 ms`; form-change frame `169 / 109 / 165 -> 139 / 109 / 176 ms`. All overlap. The third pair is slower on both sides (machine noise).
- **Wider suite:** not run. Only this scenario was compared.
- **Visual evidence:** none (no change)
- **Outcome:** no regression seen here. The form-change frame still uploads 19.4 MB in all six loads.
- **Device floor:** Google's Macrobenchmark page discourages emulators for performance numbers. Its Device Streaming rents real phones over adb; the Android Studio route works on the free plan, the command-line route needs billing on. The 30 free minutes a month and $0.15 a minute come from search results quoting Google's price page, not opened. No honest stand-in for an older laptop was found. The PowerVR DXT-48-1536 is the Tensor G5's GPU (Pixel 10), by several press reports.
- **Rollback:** n/a
- **Next action:** read the #2811 captures if pasted; else the form change's 19.4 MB upload.

### Trend note, 2026-12-23 (fourth)

- Reviewed through `b123f2cc`: draws 315 (313 until `6cdf7c45`, +2, not investigated), meshes 183. `p95Ms` flagged at `dae9a7df` and `f0f888cd` (about 6.2 and 6.0 s); not re-run at those commits. The next two points are 5.1 s with flat counts, and E20 found no slowdown between `073e9a56` and `dd56fc0e`, which span both. Recorded as unreproduced suspects.

### Board note, 2026-12-24 01:00Z — David's phone captures for #2811

- Six captures recorded as `capture-2811-1` to `-6` (`david-phone`, transcribed from Scout's relay). 1 and 2 are both off (Regult AI on Gen 2 keeps the background server from running, #2838); 3 to 6 are two pairs, off/on then on/off.
- **Background option:** p95 interval on minus off `+2.4` and `-5.5 ms`; second run minus first `+2.4` and `+5.5 ms`. Balanced estimate: option about `-1.6 ms`, run order about `+4 ms`. Not resolvable with two pairs. Advice on the card: A, keep off by default. A repeatable on-phone run is worth building only if David leans to B.
- **Form change:** a `form` frame of `74–128 ms` in all six, on builds containing #2718. The later 191 ms bake hitch does not recur at that size about 1.3 s after. The residue is tracked on #2670.
- **Target missed on or off:** `cpuP95 18.6–26.3 ms` against `13.33`. Page size differs from the first capture (822x1602 at DPR 1.31 against 411x801 at 2.63); drawn size asked of Scout.
- **Next full pass, first choice:** the form-change frame (19.4 MB upload the first suspect), then the unexplained 176 ms `street` hitch.

### Board note, 2026-12-24 02:00Z — #2811 settled, and the captures' drawn size

- **#2811 is settled as D:** David had the background option removed (chat, relayed by Scout, thread `c679096c`). #2847 does the removal. This overtakes the advice A above; the repeatable on-phone run is dropped.
- **Correction to `capture-2811-1` to `-6`:** their profile says "drawn size not relayed". Scout has now relayed it: `822x1602 css at DPR 1.31, drawn at 823x1603`. One message says all six captures, a later one says the four off/on ones (3 to 6), so 1 and 2 are slightly less certain.
- **What it means:** `capture-20261223T0457Z` drew `411x802`. The new ones drew `4.0` times the pixels, so the two sets are not like for like. Whether that explains any of the higher `cpuP95` is unmeasured. Off against on is unaffected.
- **Gate:** exit, last run 2.9 h ago. No measurement this run.

### E21 — A form change rebuilds the craft's merged copies in its first frame

- **Status:** passes its rule; kept once #2873 merges
- **Commit:** before `32af24bb`, after branch `issue-2869` · **PR:** #2873 · **Ticket:** #2869
- **Device / profile:** cloud-phone-emulated, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped
- **Scenario:** `harness/formChange.ts` with `&biomecard=on`: city 5, 2 s of flight, Fighter to Guardian, 2.5 s more; 3 loads each, side by side
- **Prior attempts:** E18 / #2718 (spread the bake after the pose settles; left this rebuild), E20's lead
- **Cause:** `holdPose` (scene.ts) remade the snapshot and stand-ins as the legs split off (#2311): 63 of 105 ms in one unminified load, and the 19.4 MB.
- **Rule, set in #2869 before the change:** change frame at least 40% shorter in every pair; no other frame in 2.5 s over the new change frame or 35 ms, whichever is more; same settled draws and picture.
- **Attempt 1, failed the rule:** rebuild from the next frame on. Change frame `133 / 131 / 178 -> 44 / 41 / 52 ms`, but the frame after it reached `59 / 61 / 53 ms`: it is long anyway (`40 / 48 / 56` before).
- **Attempt 2, kept:** wait 6 frames. Change frame `127 / 154 / 143 -> 46 / 49 / 55 ms`; longest later frame `31 / 41 / 31 -> 43 / 45 / 44 ms`; p95 `25.8 / 27.2 / 24.6 -> 23.5 / 35.5 / 25.9 ms`; settled draws 204 / 166 both.
- **Wider suite:** Guardian, Fighter, Guardian, 1 load each: `109 / 86 / 70 -> 42 / 18 / 18 ms`; one rebuild frame reached `65 ms`. `ci:fast` passed.
- **Visual evidence:** `perf:same` `street` 2 px, noise 2. `spare` flagged in one run (11,820 against 3,294) and same in another (4,701 against 9,057); the old build against itself is flagged too. Pixels are the pilot's idle motion, the radar ring, a distant light. That pose's single noise pair is not a reliable floor.
- **Not measured:** any real device.
- **Rollback:** revert #2873.
- **Next action:** confirm the merge. Then #2670's 176 ms `street` hitch, then p95 work. The two rebuild frames (35 to 45 ms) could be split by group if a phone capture still shows them.

### Trend note, 2026-12-24

- Reviewed through `6620c342`: draws 315, meshes 183, flat, nothing flagged.

### E21 update — kept, merged

- PR #2873 merged as `ef51776e` (2026-12-24T05:40:55Z); every `ci` and `visual` check green with no baseline change, the settled Guardian shots included.
- **Still open:** the gain on David's phone, unmeasured (#2670).

### E22 — Empty pools compile their plain shader at load, the instanced one mid-play

- **Status:** passes its rule; kept once #2957 merges
- **Commit:** before `ff14b654`, after branch `issue-2954` · **PR:** #2957 · **Ticket:** #2954
- **Device / profile:** cloud-phone-emulated, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped, `biomecard=on`
- **Scenario:** `harness/streetRun.ts`, 3 loads each, side by side. Walk: `PLAN=smash:90:+KeyW:+KeyQ,mis:60:KeyZ,form:60:KeyX,rest:120` with `&at=carside&death=off`. Dive: `PLAN=dive:260:+KeyS:+KeyQ,over:40` with `&shotruin=near:rumbling`.
- **Prior attempts:** never tried for pools; E19 is the same class (craft fade)
- **Cause:** `precompile.ts` read `hasThinInstances`, false at count 0.
- **Rule, set in #2954 after a one-load trial and before these loads:** no pool shader compiles after ready; card wait up by 10% at most; p95 not beyond the spread; picture unchanged.
- **Before / after:** compiles after ready, walk `6 / 6 / 6 -> 2 / 2 / 2`, dive `7 / 7 / 7 -> 2 / 2 / 2`. First-shot frame, walk `123 / 122 / 120 -> 84 / 105 / 101 ms`, dive `91 / 111 / 72 -> 78 / 77 / 75 ms` (inside the spread). p95, walk `27.8 / 29.8 / 34.0 -> 26.2 / 28.9 / 29.2`, dive `24.6 / 28.6 / 25.5 -> 24.6 / 25.6 / 25.8 ms`. Card wait, walk `17.1 / 18.0 / 17.5 -> 16.9 / 18.3 / 17.8 s`, dive `14.2 / 15.2 / 15.6 -> 14.2 / 15.3 / 15.7 s`.
- **Wider suite:** `src/render` tests, typecheck, lint, format, build pass.
- **Visual evidence:** `perf:same` `spare` 4,034 px against 10,352 noise, `street` 11,207 against 11,207.
- **Left over:** two shadow shaders (brass) on the first shot; room and glass shaders on the first building approached, 22.6 of a 44 ms frame in one profile (#2955). The rest of the first-shot frame is cold code on the first simulated step (`harness/frameMap.ts`).
- **#2670's 176 ms `street` frame:** not reproduced. Exploding cars, falling trees and poles not tried.
- **Not measured:** any real device.
- **Rollback:** revert #2957.
- **Next action:** confirm the merge, then #2955; #2889 once merged.

### Trend note, 2026-12-24 (second)

- Reviewed through `9832811a`: draws 315, meshes 183, flat. `p95Ms` flagged at `fd299c49` and `9832811a` (about 6.1 and 6.0 s), with a normal 4.3 s at `348452a8` between them. Not re-run; the known slow runner level (E16).

### E22 update — kept, merged

- PR #2957 merged as `1ed9becc` (2026-12-24T12:35:20Z); every `ci` and `visual` check green with no baseline change.
- **Still open:** the gain on a real device, unmeasured (#2670).

### E23 — A walking or parked Guardian scans every box in the city

- **Status:** passes its rule; kept once #3000 merges
- **Commit:** before `1be7d607`, after branch `issue-2999` · **PR:** #3000 · **Ticket:** #2999
- **Device / profile:** cloud-phone-emulated, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped, no biome card
- **Scenario:** `harness/streetRun.ts`, 3 loads each, side by side. Parked: `PLAN=rest:120` with `&at=chase&death=off&shotpilot=586.8:0:534.4:70`. Walk: `PLAN=walk:120:+KeyW` with `&at=carside&death=off`.
- **Prior attempts:** E5 (#2193) did the same for the landing gear only.
- **Cause:** `footWalls`, `heightAbove`, `buriedTop` and `insideAny` each walk `sim.solid`, every step.
- **Rule, set in #2999 before the fix was measured:** `stepGuardian` down 40% or more in every pair, both runs; median frame no higher; identical states.
- **Before / after, ms a frame (two steps):** `stepGuardian` parked `3.80 / 3.87 / 3.56 -> 0.24 / 0.25 / 0.16`, walk `2.87 / 3.87 / 3.65 -> 0.13 / 0.13 / 0.30`. `stepRun` parked `5.89 / 5.94 / 5.60 -> 2.29 / 2.19 / 2.32`, walk `4.05 / 5.13 / 4.90 -> 1.07 / 1.23 / 1.49`. p50 parked `18.7 / 18.8 / 17.7 -> 15.3 / 14.0 / 14.7`, walk `18.5 / 22.6 / 22.0 -> 14.3 / 18.0 / 20.0`. p95 parked `35.3 / 28.2 / 29.3 -> 25.2 / 23.6 / 24.0`, walk `36.0 / 44.5 / 42.0 -> 26.1 / 30.4 / 38.2`.
- **Trap:** `nearBoxes` (3D) is wrong for the city: `sinkBoxes` moves boxes down in place during a fall. `nearColumns` leaves height out.
- **Wider suite:** `ci:fast` 11,450 passed, 1 failed (a coverage guard in the new test, since fixed by its starting spots; full suite not run again after).
- **Visual evidence:** `perf:same` `street` 14,063 px against 20,421 noise; `spare` did not finish.
- **#2955 checked:** dive with `&biomecard=on&shotruin=near:rumbling`, `e3bd730f` against `1be7d607`, 3 loads each: compiles after ready `2 / 2 / 2 -> 0 / 0 / 0`; card wait `16.8 / 14.5 / 14.6 -> 16.7 / 14.6 / 15.4 s`; p95 `26.0 / 23.3 / 23.4 -> 23.5 / 21.6 / 20.6 ms`. Those commits differ by more than #2989.
- **#2978 (wing sweep):** draws taken from its builder's PR #2993, not re-measured: toggle on costs `+110` desktop, `+41` phone, moving or not; off costs nothing.
- **#2670's 176 ms `street` frame:** not reproduced by driving through a mailbox (60 ms), a car on its last hit (41 ms) or a walk through parked cars (80 ms). One load each, not run alone. A car exploding is not covered: `shotdrive=dying` blows on the first step, inside the harness's warm-up. Falling trees and poles not tried.
- **Lead, not explained:** with `&biomecard=on`, both loads that start on foot (`shotpilot`, `shotdrive`) hit the card's 15 s cap (69 and 71 programs, against 85). Three loads ran at once, on the fake clock. A player's run starts in the craft, so no player path is known.
- **Not measured:** any real device.
- **Rollback:** revert #3000.
- **Next action:** confirm the merge, then the `street` frame with a car exploding, then work in flight (render about 6.2 of 10.8 ms a frame in the dive).

### Trend note, 2026-12-24 (third)

- Reviewed through `1c6d3dda`: draws 315, meshes 183, flat. `p95Ms` flagged at `b9cbd358` (about 6.0 s), 3.2 to 4.3 s since. Not re-run; the known slow runner level (E16).

### E23 update — kept, merged

- PR #3000 merged as `046e0fd9` (2026-12-24T19:04:04Z); every `ci` and `visual` check green with no baseline change, independent review passed.
- **Process note:** `cityRules.ts` is under `src/core/net/`, so the TDD gate applied. A lossless change there needs `No new behaviour:` in the body and a `Mutation:` / `Pinned:` commit then its undo; have them in the first push.
- **Untested:** the fallback for shoves over 16.5 m in one step (review nit; right by reading).
- **Still open:** the gain on a real device, unmeasured (#2670).

### Trend note, 2026-12-25

- Reviewed through `e085820c`: draws 315, meshes 183, flat. `p95Ms` flagged at `1be7d607` (about 6.0 s) and `75ba97b1` (5.6 s), 3.0 to 4.3 s between and since. Not re-run; the known slow runner level (E16).

### E24 — The first form change after a city join links the craft's shaders again

- **Status:** passes its rule; kept once #3054 merges
- **Commit:** before `97055426`, after branch `issue-3027` · **PR:** #3054 · **Ticket:** #3027 (David, Firefox, two 0.8 s freezes)
- **Device / profile:** cloud headless Chromium, 960x540, desktop profile, real clock, GPU draws skipped
- **Scenario:** `harness/joinRun.ts <dist> <out> relay` with `KEYS=KeyX,KeyX`: title, join a local server alone, 6 s of flight, Guardian, back; 3 loads each, side by side
- **Prior attempts:** E18 / #2718, E21 / #2873 worked on the same moment with `biome=city`, where the light is there from boot: 0 links, so they could not see this.
- **Cause:** Babylon keys a shader by its text, and a mesh's defines keep the order it first met them. The craft draws under 3 lights; the city's daylight adds `LIGHT3` last. The merged copies, made at the first form change, start with 4 and list it in line. 4 links in `forceCompilationAsync` 0.42 s after the key, 4 in the canopy's target 1.3 s later, as in David's profile.
- **Rule, set after the first diagnosis and before these loads (not posted):** no PBR link after the first change in any load; no more links behind the card; card wait up 10% at most.
- **Attempt 1, failed the rule:** reset every mesh the light names. Links after the key `8 -> 0`, but behind the card `85 -> 99`: 13 shaders no light touches, and one shadow shader, went with their only user.
- **Attempt 2, kept:** reset only meshes whose shader counts lights. After the key `8 / 8 / 8 -> 0 / 0 / 0`; behind the card `85 / 85 / 85 -> 85 / 84 / 85`; longest frame in 3 s `239 / 239 / 265 -> 55 / 54 / 102 ms`; card wait `13.5 / 13.9 / 17.3 -> 14.3 / 14.2 / 16.6 s`.
- **Wider suite:** 1,665 `src/render` tests, typecheck, lint, format pass. The full suite timed out locally; left to the PR's CI.
- **Visual evidence:** `perf:same` `street` 13,183 px against 13,190 noise. An earlier run flagged `street` (29,337 against 0; the diff shows smoke, flames, windows, sky, none on the craft) and `spare` (14,185 against 7,107), the latter the same on a repeat (64,441 against 66,611).
- **Single player's arrival from space:** same flaw and fix by a unit test only, not run in a browser.
- **Lead, not explained:** about 20 small shaders still link in the first 4 s after the join's card says ready, with a frame of 400 to 670 ms in the first 5 s, on both builds. Whether the cover still hides it is unknown. Close to #3028.
- **Harness trap:** the title has its own `biomeReady`; a join run must wait for the second one.
- **Not measured:** Firefox, any real GPU, a second player in the world.
- **Rollback:** revert #3054.
- **Next action:** confirm the merge, then the join's first 5 s (the lead above).

### E24 update — kept, merged

- PR #3054 merged as `3f1f1b5a` (2026-12-25T01:04:53Z); every `ci` and `visual` check green with no baseline change.
- **Still open:** David's own retest in Firefox (#3027).

### Trend note, 2026-12-25 (second)

- Reviewed through `90211643`: draws 315 -> 324, meshes 183 -> 186, all at that commit. Cause: #3074 turned nozzle steering on by default. Same city flight, `feetsteer=on` against `off`, desktop, 40 frames: +10 and +7 draws on alternate frames, every frame, stick level. Kept by David (#3020), so the reference moves. `p95Ms` flagged at `90f7708d` (5.9 s), 3.0 to 3.5 s in the four since: the known slow runner level (E16).

### E25 — First Earth town measurement, and a loading card that could never finish

- **Status:** passes its rule; kept once its PR merges
- **Commit:** before `ebb5f63b`, after branch `issue-3094` · **PR:** #3096 · **Ticket:** #3094
- **Device / profile:** cloud headless Chromium, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped
- **Scenario:** `harness/cardReady.ts <dist> "biome=earth&cityseed=5&intro=0"`, real clock, card on; before and after side by side
- **Prior attempts:** never tried. E23 saw the cap on loads that start on foot and knew no player path; Earth is one (Start in, Earth).
- **Cause:** `DynamicTexture` is not ready until its first upload, and the lift's button panel was first painted on the first lift ride. Found by listing what was not ready each time the wait asked: that mesh and its texture, nothing else, from 7.9 to 17.5 s.
- **Rule, set in #3094 before the fix was measured:** `ready` in 3 of 3 loads on Earth, and still `ready` in the city.
- **Before / after:** Earth `capped` 17685 / 17523 / 17506 ms -> `ready` 8677 / 8487 / 8516 ms from navigation. City (`at=chase`), one load each: `ready` 17747 -> 17868 ms.
- **Earth's counts:** held poses, desktop: `earth` 50 draws, 160,097 triangles; `earthedge` 24 draws, 80,475. Phone: 30 / 81,838 and 19 / 70,010; city `street` 168 / 653,690. Held poses there drew no render target, so they understate Earth: walking (`streetRun.ts`, `BIOME=earth`, `PLAN=walk:240:+KeyW`) draws 96-130 phone, 176-204 desktop.
- **Earth's CPU, cloud:** walk p50 9.2 ms phone, 10.5 ms desktop, one load each.
- **Second finding, #3095:** `office`, `vending`, `rooms`, `venue` are fetched and built on the first approach to a house, about 4 s in: longest frame 77-105 ms in 4 phone loads. Not fixed.
- **Harness traps:** the last frame of a run is the unmuted one (400-750 ms): ignore it. `perf:city` needs about 40 s a pose here; two at once time out.
- **Visual evidence:** none needed; the panel is hidden until a lift is ridden.
- **Not measured:** any real device; Earth with foes in number, the Cyclone at speed, the open PRs #3086, #3091, #3093.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge, then #3095 against its rule, then the Cyclone ride through town.

### E26 — Earth's furniture behind the card, and office meshes made as a floor needs them

- **Status:** passes at the frame it targets, short of its rule on the whole walk; kept once its PR merges
- **Commit:** before `723ea622`, after branch `issue-3095` · **PR:** #3138 · **Ticket:** #3095
- **Device / profile:** cloud headless Chromium, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped
- **Scenario:** `BIOME=earth PLAN=walk:240:+KeyW harness/streetRun.ts <dist> <out> phone "&biomecard=on"`, 4 loads each, alternating; `harness/cardReady.ts` for the card
- **Prior attempts:** never tried for kits. #675 sliced their loading; #2955 (E23) warmed the rooms' shaders.
- **E25 confirmed on main:** Earth's card says `ready` in every load of this run, 5.6-6.3 s at first and 4.9-5.1 s later, where it was capped at 17.5 s. #3108 (fewer glTF extensions) is in this build too.
- **Rule, set in #3095 before any fix:** no kit requested after the card lifts in 3 of 3 loads; longest frame of the walk down by at least half; card at most 1 s longer.
- **Steps:** kits alone left a 47 ms frame: `InstanceSet` made meshes for every item of the building's kits, 26 ms. Made on first placing instead: 22-30 ms. The furniture's shader warmed behind the card: 17-20 ms.
- **Before / after:** house frame 41-55 -> 17-20 ms; longest of the whole walk 52/44/55/41 -> 22/34/28/25 ms (median 48 -> 26.5, -45%, not the half asked); late kit requests 4 -> 0; shaders linked in the walk 1 -> 0; card 4860/4950/4882/5145 -> 5135/5250/5239/5218 ms. City card 10553 -> 10661 ms, one load each.
- **What is left:** the first step of the walk, 22-34 ms, on both builds. Not looked into.
- **Visual evidence:** 8 shots, 0 pixels different, floor 0 (listed in the PR).
- **Not measured:** any real device; the gain in Macross City, whose offices use the same path.
- **Harness trap:** `streetRun.ts` runs with no card by default, so a shader warmed behind the card still links in play there. Pass `&biomecard=on` for anything warmed. A warmed shader must use the same look: insides draw with `playerLook`, not the city's.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge; then the first-step frame, and the Cyclone ride through town.

### E26 update — kept, merged

- PR #3138 merged 2026-12-25T16:07:44Z.
- **Correction:** the "first step of the walk, 22-34 ms" is not the first step. With 30 still frames before the walk, the long frame stays at frame 61, and the Cyclone ride has it there too (28-31 ms, every load). It is in the game's step, as the first Scouts appear. Not looked into.

### Trend note, 2026-12-25 (third)

- Reviewed through `d3a53390`: draws 329, meshes 186, flat. `p95Ms` flagged at `723ea622` (6.0 s), `7e335320` (4.35 s) and `d3a53390` (4.5 s), 3.1 to 3.2 s in the three between. Two in a row so far, not three; not re-run. If the next run is flagged too, reproduce it. Reference moved to 329 for #3106 (E26).

### E27 — A house's furniture, planned and made in slices before its inside shows

- **Status:** passes at the third house (51%), just misses 40% at the second (39%); kept once its PR merges
- **Commit:** before `3975f13a`, after `d6a9084e` · **PR:** #3165 · **Ticket:** #3162
- **Device / profile:** cloud headless Chromium, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped
- **Scenario:** `BIOME=earth PLAN=ride:300:+KeyW harness/streetRun.ts <dist> <out> phone "&biomecard=on&shotdrive=whole"`, first measurement of the Cyclone through town; 3 loads each, alternating, after 4 baseline loads
- **Prior attempts:** E18 / #2715 sliced the walls and glass, not the furniture; E26 / #3138 made office meshes lazily.
- **Cause:** `officeView.ts`'s first frame plans the whole floor (9 ms), lays out the shop's fittings (9 ms) and makes the kit meshes (4 to 12 ms).
- **Rule, set in #3162 before the change:** longest frame at the second and third houses at least 40% shorter (middle load), no other frame longer beyond the spread, same furniture, same picture.
- **Before / after, longest frame near each house:** first `21.9/21.8/22.7 -> 19.3/17.5/20.2`; second `21.8/21.2/19.9 -> 11.4/12.9/13.5`; third `23.4/19.3/26.2 -> 11.9/11.4/9.8 ms`. p50 `7.4/7.3/7.1 -> 7.7/7.9/7.3`, p95 `11.2/11.1/10.5 -> 11.4/11.4/10.1`.
- **Ride's counts:** 85 to 180 draws a frame, mean 141, on the phone profile.
- **Cost:** furniture 1, 5 and 11 frames later at the three houses (30 fps, one load each).
- **Visual evidence:** 8 shots of furnished rooms, streets and the ride, byte-identical. `perf:same` not run.
- **What is left:** the first house (first draw of its furniture, mostly browser time), and the Scouts' frame at 2 s.
- **Not measured:** any real device; Macross City, same code.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge; then the Scouts' first-sight frame, and the Scout hunting.

### E27 update — kept, merged

- PR #3165 merged as `04d52857` (2026-12-25T22:52:33Z); every `ci` and `visual` check green with no baseline change, full `ci:fast` green locally, independent review passed.
- **Review follow-up, debugging only, no known trigger:** `prepare()` in `officeView.ts` swallows a planning error, and a shop plan that threw stays in `begun` (`shopFit.ts`), so `shopFitOf` then returns `undefined` and the guard logs an unrelated TypeError. Fix: log in the catch, drop the plan when it throws. `makeNext` (`kitView.ts`) also takes an item off its list before making it.
- **Watch:** a building's whole inside now waits for up to three floors of planning. If David notices empty or painted windows as he rides, plan only the eye's floor before it shows.

### Trend note, 2026-12-26

- Reviewed through `66065fd3`: draws 329, meshes 186, flat. `p95Ms` flagged there (4.5 s), after 3.1, 3.4 and 3.1 s unflagged. The runs fall into two levels, about 3.1 to 3.4 s and 4.35 to 4.5 s, with equal counts: the runner, as in E16. The two-in-a-row note from the last run is closed; nothing re-run.

### E28 — The run's first steps, taken behind the loading card

- **Status:** passes its rule, Earth only just; kept once its PR merges
- **Commit:** before `66065fd3`, after branch `issue-3180` · **PR:** #3181 · **Ticket:** #3180
- **Device / profile:** cloud headless Chromium, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped
- **Scenario:** `harness/streetRun.ts`, `&biomecard=on`: `BIOME=city PLAN=still:125`, `BIOME=earth PLAN=ride:150:+KeyW` with `&shotdrive=whole`; before and after side by side
- **Prior attempts:** never tried.
- **Corrects E26:** its update said the long frame at 2 s was the Scouts appearing, not the first step. It is the first step: the card holds the run until it opens (`card=open` the frame before), so still frames did not move it. With `?scout=off` it is still there (29 ms), and at the same frame from another start.
- **Cause:** cold code. 19 to 28 functions first seen in the profile in that frame, 1 to 9 in its neighbours; no single hot function. City: 24.5 of 40 ms in the step; Earth 14.7 of 27.
- **Rule, set in #3180 before measuring:** median first frame at least 40% shorter in both; no other of the next 100 longer beyond the spread; card at most 100 ms longer; a rehearsed run identical to one never rehearsed.
- **Before / after, first frame:** city, 6 loads, `34.6/40.9/41.9/39.3/33.7/39.2 -> 25.2/18.9/19.9/20.3/16.8/17.1` (median `39.3 -> 19.4`); Earth, 3 loads, `32.4/30.6/34.1 -> 20.5/19.0/19.3` (`32.4 -> 19.3`, -40.4%).
- **Longest of the next frames:** city `17.4-25.7 -> 12.5-27.4`, Earth `13.1-25.6 -> 14.2-19.1`, overlapping. City went from 3 to 6 loads because of the 27.4: drawing, not the step.
- **Card wait, median:** city `13749 -> 13805`, Earth `5733 -> 5828 ms`.
- **Visual evidence:** last picture of each load byte-identical, card on, but one city load whose card opened 4 frames sooner.
- **Scouts priced on the way:** `harness/scoutBench.ts` (Node, `stepRun`, 20 s riding): 1, 5, 9, 12 Scouts give step p99 0.36, 0.70, 0.80, 1.11 ms. They do all plan on the same tick, but 12 ways cost 1.2 ms. Not worth staggering.
- **Not measured:** any real device; a shared world's join, left out of the change.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge. What is left in that frame is drawing. Then the join's first 5 s.

### E28 update — kept, merged

- PR #3181 merged as `c4389d08` (2026-12-26T04:41:33Z); `ci` and `visual` green with no baseline change; independent review passed with no findings.
- The review also rehearsed through the local server's view of the run, as the page does (the PR's test uses a whole run): 20 cases, nothing thrown or changed, the next 400 steps identical.

### Trend note, 2026-12-26

- Reviewed through `09f99940`: draws 329 and meshes 186, flat since E26. `p95Ms` flags at `66065fd3`, `a1ffaf34` and `e43cfcd6` (4.5 to 4.9 s) sit between runs of 3.2 to 3.4 s: the slow runner level (E16), nothing reproduced.

### E29 — A joined city's views, asked for before the world is entered

- **Status:** attempt 2 passes its rule; kept once PR #3225 merges
- **Commit:** before `ecfd86f0`, after branch `issue-3221` · **PR:** #3225 · **Ticket:** #3221
- **Device / profile:** cloud headless Chromium, 960x540, desktop profile, real clock, GPU draws skipped
- **Scenario:** `harness/joinRun.ts <dist> <out> relay`, now marking when the card goes down; before and after side by side, 4 loads each, plus one with `&mpcoop=on`
- **Prior attempts:** none on this. Closes E24's lead: the 250 to 510 ms frame after "ready" is behind the card, which comes down 2.9 to 3.5 s after it.
- **Hypothesis:** the wait covers the city, but the page only makes its views once `enter` sets the city and its rules, so they come in with the player already in the world.
- **Rule, set in #3221 before measuring a change:** ready to card down at least 40% shorter; join to card down at most 5% longer; no more shaders, and no longer frame, between the card and the first form change; picture unchanged.
- **Attempt 1, failed the rule:** views asked for in `build`, all of them in by the end of the wait. Ready to down `3.4 -> 0.75 s`, shaders in flight 0, but the longest frame in flight was 61 to 127 ms against 26 to 84. The profile shows no single function: about 15 frames of cold code the old wait had hidden.
- **Attempt 2, passes:** the same, with 20 more frames under the card, 1 s at most. Ready to down `3.36 (3.36-3.40) -> 1.46 s (1.33-1.60)`; join to down `17.9 -> 17.3 s`; shaders in flight `0-3 -> 0`; longest frame `76 (62-90) -> 28 ms (23-33)`. Waves on, one load each: `3.40 -> 1.56 s`, `116 -> 30 ms`.
- **On the way:** the glass's four synthesised stand-ins cost over 100 ms in the first city frame with sound, in single player too; now made only for a break heard before the files.
- **Wider suite:** `ci:fast` green (12 min on a cold cloud box), build green.
- **Visual evidence:** one picture of each build looked at; the page's counters for shops, beacon and supplies equal. No pixel comparison: real clock.
- **Harness traps:** an unminified build is refused by the boot-chunk guard, so profile the normal one and map it with `harness/profGap.mjs`. A profile stopped mid-run adds a frame of over 100 ms.
- **Not measured:** any real device, Firefox, a slow network (where `firstFrames`' 3 s cap could end first).
- **Rollback:** revert the PR.
- **Next action:** confirm the merge. Then #2670's 176 ms street frame with a car exploding.

### E29 update — kept, merged

- PR #3225 merged as `a624e955` (2026-12-26T12:55:29Z); every `ci` and `visual` check green with no baseline change.

### E30 — The Perf trend flight at 100 ms a frame instead of 50

- **Status:** open
- **Commit:** 255bd980 · **PR:** #3262 (#3260)
- **Device / profile:** cloud-swiftshader, 1280x720
- **Scenario:** `npm run perf`, the standard 30 s route, seed 5, ghosts 0
- **Prior attempts:** never tried (E1 and #1994 changed the alarm rule, not the flight)
- **Diagnosis:** the job is slow, not hung. Two killed runs (5ce331ec, 97ebfbc3) logged a steady 4.1 s a frame to frame 500 and died at the 40 min limit; 600 frames there need about 43 min. 6c31a61a, on a faster runner, took 2.7 s a frame and finished. This corrects the earlier note of "no output before the kill". Of the last 60 runs 40 were cancelled (killed, or replaced in the queue) and 19 finished.
- **Hypothesis:** the same 30 s flown in 300 frames instead of 600 halves the job (about 22 min on the slow runners) and covers the same places, because the sim is stepped at 60 Hz either way
- **Rejection criterion:** mean draws or active meshes differ by more than 3% from the 600-frame flight, or p95/p50 by more than 10%, or any stretch of the flight's frame cost is lost (compare the two in ten 3 s windows)
- **Before / after (one run each, back to back, 255bd980):** 600 frames -> 300 frames: draws `329 -> 329`, meshes `186 -> 188`, p50 `811.5 -> 813.6 ms`, p95 `1175.5 -> 1169.1 ms`, p95/p50 `1.45 -> 1.43`, mean `866.8 -> 862.4 ms`, longest `1594 -> 1254 ms`, timed frames `520 -> 259 s`. Ten 3 s stretches: relative cost within 6% in each. Passes every criterion.
- **Limits:** one run a side, so no spread. Expected 22 min on slow runners is arithmetic from their logs, not seen yet. Fewer samples catch fewer single hitches; the trend judges p95 and draws only.
- **Outcome:** passes; route version 2, a new history (nothing flagged until 3 runs are stored).
- **Rollback:** revert the PR.
- **Next action:** after the merge, check that a slow runner (4 s a frame) records a line with route 2.

### E30 update — merged, one check left

PR #3262 merged (05463f0c 2026-12-26T19:40:33Z), CI green. Kept once a slow runner (about 4 s a frame) records a route 2 line on main; not seen yet.

### E30 update — kept

- Slow runners now record route 2: `574d6ebc` at a mean 4.6 s a frame in 26.4 min, `4695efb6` at 4.7 s, `371100ba` at 4.7 s, `f714dddb` at 4.8 s. All 329 draws, 188 meshes.

### Trend note, 2026-12-27

- Reviewed through `f714dddb`. `371100ba` flags `p95Ms` (8.0 s): the slow runner group (E16). Its p95/p50 is 1.86, against 1.87 to 1.91 on its neighbours, and draws are flat. Not re-run at its SHA and parent; suspect not reproduced.

### E31 — The Invid's gaze light builds its shader when it first shows

- **Status:** passes its rule; kept once its PR merges
- **Commit:** before `2b0ae6ba`, after branch `issue-3283` · **PR:** #3284 · **Ticket:** #3283
- **Device / profile:** cloud headless Chromium, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped, `biomecard=on`
- **Scenario:** `BIOME=earth PLAN='land:130' harness/streetRun.ts <dist> <out> phone '&biomecard=on&at=opening'`, 3 loads each, alternating
- **Prior attempts:** never tried for scale. Same class as E19, E22, E23.
- **Cause:** the light is hidden at scale 1 while the card's precompile runs, then stretched unevenly to show. Babylon adds `NONUNIFORMSCALING` for that, a different shader. Read from the linked program's defines.
- **Rule, set in #3283 after 3 baseline loads and before the fix was measured:** shaders after ready 1 -> 0; that frame's median at least 40% lower; card wait at most 5% longer; same look.
- **Before / after:** shaders after ready `1/1/1 -> 0/0/0`; that frame `19.5/23.8/21.0 -> 5.8/5.6/5.5 ms` (median -73%); longest frame of the landing `19.5/23.8/21.0 -> 13.4/13.6/13.1 ms`; card wait `4862/4936/4772 -> 4932/4887/4775 ms` (+0.5%); draws there 30 both.
- **Visual evidence:** `earth-opening-eye`, 3-frame strip, byte-identical.
- **Not measured:** any real device.
- **Priced on the way, one load each, same profile:** Cyclone ride, fold, run, fire and missiles: 0 shaders linked in play. Draws rose 98 to 137 before the fold, as the town came into view, and to 156 firing missiles; median 8 to 10 ms. The opening's landing and yard draw 20 to 33 a frame, median 5 to 6 ms.
- **Not covered:** the opening's engine start and the Scouts' turn. The scripted keys never started the engine (a press skips nothing in the first 600 ms, and my timing after that was off).
- **Rollback:** revert the PR.
- **Next action:** confirm the merge; drive the engine start and the turn; check other hidden meshes that are stretched only when shown.

### E31 update — kept, merged

- PR #3284 merged as `785aceef` (2026-12-27T02:19:49Z); every `ci` and `visual` check green with no baseline change.
- **Still open:** the gain on a real device, unmeasured.

### E32 — What the three Earth toggles cost: searching eye, dust trails, rooftop birds

- **Status:** no-change (all three fit)
- **Commit:** `1b04009b` · **PR:** none yet (#3309, #3310, #3308 shipped them)
- **Device / profile:** cloud headless Chromium, Pixel 7 at DPR 0.5, no CPU throttle, GPU draws skipped, `biomecard=on`
- **Scenario:** `BIOME=earth harness/streetRun.ts`, seed 5, 33 ms frames, toggle off and on alternating, 3 loads each. Eye: `shotpeek=8:1`, 150 frames. Dust: flat out from `at=edge`, looking back, 150 frames. Birds: Cyclone started beside the first flock, 108 frames.
- **Prior attempts:** never tried
- **Rule, set after one trial load with the eye on (it showed a 27 ms frame as the light first shows) and before the rest:** a toggle fits if it links 0 shaders in play, adds at most 1 ms to the median frame, and its longest frame is at most 13.33 ms or no longer than with it off (spreads overlapping). Otherwise find the cause.
- **Results, 3 loads each, off / on** (frames after the card's first live frame; dust: the 153 frames with dust in the air)

| | median ms | p95 ms | longest ms | draws | shaders in play |
| --- | --- | --- | --- | --- | --- |
| Eye | 8.9 10.5 8.2 / 8.2 6.7 7.7 | 12.5 15.5 13.2 / 12.6 10.3 10.7 | 18.5 19.0 18.5 / 16.2 14.3 14.6 | 130 / 130 | 0 / 0 |
| Dust | 6.7 6.4 5.5 / 6.3 7.2 5.8 | 10.0 8.6 7.6 / 9.3 10.5 8.1 | 23.1 12.2 11.3 / 10.7 15.3 13.9 | 74.9 / 75.9 | 0 / 0 |
| Birds | 7.3 8.3 6.7 / 7.4 7.7 6.7 | 10.0 10.8 10.0 / 10.1 9.4 9.1 | 13.0 11.7 10.6 / 12.7 12.0 11.0 | 85 / 86 | 0 / 0 |

- **The eye's first showing** fell in the frame the card lifts (f61: off 22.2 27.6 23.9, on 27.7 19.9 20.6 ms), so that one is not separable. It went out and came on again at f122, alone: 6.9 6.3 7.3 ms on, 8.1 13.6 8.1 off.
- **Birds in flight** upload about 41 kB a frame more.
- **Thrown away:** the first dust set (3 pairs, 150 frames). The picture showed the ride reached sand only at the very end. Re-run at 280 frames.
- **Visual evidence:** last-frame pictures looked at for all three; the red light and the dust are in theirs. The birds had left the view by then; draws and uploads show them flying.
- **Not measured:** the graphics card's work (dust overdraw, capped at 1.5 screens on a phone), any real device, a whole Invid wave's dust.
- **Lead closed on the way:** one see-through city shader (about 4.6 ms of main thread) links at f95 of a ride from `?at=edge`, toggles on or off. That pose starts beside a door, so the plain material is not worn behind the card. Default, saddle and yard starts: 0 links, one load each. Capture pose only, no ticket.
- **Outcome:** each passes the rule. No change made.
- **Next action:** #3265.

### E33 — Second start: where the busy time goes (#3265)

- **Status:** open, diagnosis only
- **Commit:** `1b04009b` · **PR:** none
- **Scenario:** `budget:return --free --no-draw --visits 2 --cpu-profile`, visit 2, one profile, grouped by `harness/startGroups.ts`. Real-card split: Tower's comment on #3265 (RTX 4070 SUPER, 4.55-4.71 s to play on visit 3).
- **Found:** 6.6 s busy: game code 2.5 s, shader links 1.2 s (about 0 on the real card), shader text 0.86 s, texture upload 0.63 s, garbage 0.17 s. Largest game file by nearest frame `core/hullPlating.ts` 343 ms; `render/scene.ts` 1262 ms is mostly drawing during the load.
- **Target:** 15% of visit 3, about 0.7 s on David's PC.
- **Next action:** claim #3265, set the rule, try hull plating first, then shader text.

### E34 — A phone on a very large page draws 4 million pixels (#3365)

- **Status:** open, waits on a real phone
- **Commit:** `127ff7df` (tiers), `f811fe15` plus the change (cap) · **PR:** #3380
- **Device / profile:** cloud, headless Chromium, touch or mouse profile; the report is a PowerVR DXT-48-1536 phone
- **Scenario:** Macross City, `at=chase`, seed 5. `harness/tierRun.ts` (real time, GL draws skipped), `harness/drawCap.ts` (fake clock, really drawn)
- **Prior attempts:** never tried. #2811's captures drew 823x1603; the 2026-12-23 one 411x802.
- **Hypothesis:** the phone was limited by pixels: frame p95 57.7 ms against 28.1 ms of CPU work. A limit of 1.32 Mpx should bring its interval down to the level of the #2811 captures (p50 16.5-17.8, p95 19.9-30 ms).
- **Rejection criterion:** on the phone, an off/on pair on the same page size with overlapping p50 and p95.
- **Which settings the phone had:** the phone ones. Capture 201 draws / 142 meshes; cloud touch 180 / 128 at both sizes, cloud mouse 293 / 179. So not a wrong device test.
- **Before / after (cloud, software renderer, so direction only):**

| Page | Cap | Drawn | Draws | Frame |
| --- | --- | --- | --- | --- |
| 1464x2722 | off | 3.99 Mpx | 235 | about 2.3 s (2 frames, tests beside it) |
| 1464x2722 | on | 1.32 Mpx | 235 | about 1.0 s (2 frames, tests beside it) |
| 411x802 | off and on | 0.33 Mpx | 235 | picture pixel-identical |

- **Visual evidence:** `shots/2026-12-27/draw-cap-off-on.png` on `decision-media`: a little softer in fine detail, framing and HUD unchanged.
- **Outcome:** none yet. The phone's GPU time was not in the capture, so pixels as the cause is an inference.
- **Not explained by this:** CPU work p95 28.1 ms is itself over 13.33 (step 11.1, render 19), and JS heap 853 MB against 391-441 MB in earlier phone captures.
- **Rollback:** the toggle is off by default; delete `src/render/devices/drawSize*` and its lines in `main.ts`.
- **Next action:** record the phone pair when it comes. If it helps, a decision card through Tower before it becomes the default. If not, reject and profile the CPU side.

- **Update 2026-12-27 15:33Z:** PR #3380 merged (`6c11ff08`), CI green, full local `ci:fast` passed. The toggle is off by default. Still waits on the phone pair; Tower thread `2909b33c`.

- **Update 2026-12-27 19:55Z, phone pair in (card #3386, build `03e03b7`, "Desktop site" ticked, one capture each, flights not identical):**

| Cap | Drawn | p50 / p95 / p99 | Worst hitch | Missed | CPU p95 (step / render) | Draws / meshes | JS heap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| off | 1463x2722 | 33.1 / 57.4 / 71.6 ms | 117.4 ms | 1291 in 43.8 s | 22.7 (9.3 / 15.1) | 210 / 145 | 391 MB |
| on | 842x1567 | 17.6 / 26.6 / 34.1 ms | 46.1 ms | 306 in 49.2 s | 20.7 (6.9 / 14.7) | 202 / 142 | 391 MB |

  Rejection criterion (overlapping p50 and p95) not met, and both land in the range predicted from the #2811 captures. **Kept**, still off by default: Tower asked for David's card (thread `da26b499`). The 853 MB heap did not recur. **Next:** profile the CPU work on phone settings in the city (20.7 ms p95 against 13.33), #3365.

### E35 — Where the city's CPU time goes on phone settings (#3365)

- **Status:** kept, merged 2026-12-27 21:46Z (`daa5b52d`), CI and `visual` green; no phone measurement
- **Commit:** `128a9f69` · **PR:** #3410
- **Device / profile:** cloud, headless Chromium, touch, 842x1567 (what the phone drew with the pixel cap on), GL draws skipped
- **Scenario:** Macross City, `at=chase`, seed 5, KeyA held. `harness/tierProf.ts` + `profMap.ts` (profile), `meshCount.ts`, `frameArms.ts` (arms switched every 2 frames), `offerCheck.ts`
- **Prior attempts:** never tried.
- **Profile, ms a frame (7.5 in all):** Babylon's scene render 4.8, of which drawing meshes 2.5, picking what to draw about 1.0 to 1.4, render targets 1.0; simulation step 0.7. The rest is spread thin: no single game function over 0.4. The phone's 14.7 ms render p95 has the same shape by inference only; no phone profile exists.
- **Hypothesis:** 735 of 1,020 meshes are off, and Babylon does a map lookup and a vertex count on each before asking. Offering only the switched-on ones should save 0.3 to 0.5 ms.
- **Rejection criterion:** the paired difference is not below zero, or any switched-on mesh is left out. (Set after the profile, before `frameArms.ts` ran.)
- **Before / after:** whole frame p50/p95 `10.5/14.5 -> 10.0/13.1` (seed 1), `10.6/15.0 -> 10.1/14.1 ms` (seed 2). Paired `-0.49 ± 0.22`, `-0.34 ± 0.34`. On the new build the same arm adds `0.05 ± 0.58`. Seed 2 alone does not clear zero.
- **Weak designs, do not reuse:** 3 s or 1.3 s alternating segments with CDP metrics cannot see under about 1 ms; 4x CPU throttling in the cloud is far slower than the phone (step+render p95 174 ms).
- **Harness limit:** `frameArms.ts` drops blocks that do not hold each arm twice, so only 22 to 75 of about 300 blocks counted. Align blocks to the bag before the next use.
- **Wider suite:** `ci:fast` passes. Draws 181-200 before, 183-196 after, varying run to run on both.
- **Visual evidence:** 928 frames with a form change, 0 switched-on meshes left out. `perf:same` on `earth`: before/after 29,989 px differ, the same as two loads of the old build, so same. Street and towers timed out at 330 s; CI's `visual` covers them.
- **Also rejected here:** caching the window size (index row above).
- **Rollback:** revert the PR.
- **Next action:** drawing meshes (2.5 ms, about 130 active meshes, 180-200 draws) is the largest part. List draws by mesh and pass on phone settings and look for what can be joined or left out. A real phone profile would beat any more cloud shares.

### E36 — Sixteen Scouts at once on Earth (#3443)

- **Status:** open, waits on a real GPU and a real phone. Measurement only, nothing changed.
- **Commit:** `aa5e8dcf` · **PR:** none
- **Device / profile:** cloud, headless Chromium, phone profile at DPR 0.5, GL draws skipped, V8 profiler on, fake clock at 17 ms a frame
- **Scenario:** `?biome=earth&cityseed=5&saddlegun=off&shotbunch=1` or `16`; wait for the card (frame 116), transform, one salvo, 240 frames. `harness/crowd.sh` + `streetRun.ts` (new `STEP`), `crowdSum.cjs`. Four loads each, alternating.
- **Prior attempts:** E28 timed 12 Scouts' thinking in Node (cheap). Drawing them was never timed.
- **Hypothesis:** counts said 16 fit. No rejection limit was set before the run.
- **Result (ms, range of the four loads):**

| | 1 Scout | 16 Scouts |
| --- | --- | --- |
| Whole run p50 | 4.2-5.5 | 6.6-8.4 |
| Salvo landing p50 / p95 / max | 4.5-6.3 / 6.6-9.1 / 8.3-12.4 | 7.3-10.5 / 12.3-15.2 / 16.3-22.6 |
| Draws in the saddle / in armour | 143 / 146 | 173 / 176 |
| Shaders linked in play | 0 | 0 |

- **Where the extra goes (profile, 2 loads each, ms a frame averaged with the harness's own frames, so shares only):** scene render +0.8 (choosing meshes +0.4, of it skeletons +0.2), `scoutMoves.ts` +0.25, `stepScout` +0.14. Nothing dominates.
- **Longest frame:** the first kill (f259) in all four crowd loads; profile spread thin, no link or large upload.
- **#3436 droplets:** draws go up 4 with 10 down and 5 with 1 down, so they do not grow with the crowd.
- **Transform:** one 12-27 ms frame at the key in both arms, 0 links.
- **Harness lessons:** Earth takes no input until `card=open` (about 116 frames), so a plan must wait. `perf:city --live` with a long settle ends in MIA. In the cloud, a 4 s settle samples a half-loaded town (49 draws).
- **Next action:** read the PC and phone numbers when they come (Tower asked on the board). Then E35's next step, drawing meshes in the city.

### E36 update — PC run

- Main `aa5e8dcf`, RTX 4070 SUPER, 2560x1305 (#3443): 16 Scouts still 2.7 ms, p95 4.9; live 4.5 ms, p95 10.9, one 3 s sample. Fits. Only David's phone is left.

### E37 — One or two houses falling with a full wave in view (#3418)

- **Status:** measurement closed on cloud; the fix found on the way is PR #3567, open.
- **Commit:** `860b2bea`, and the same with PR #3559 merged in · **PR:** #3567 (#3562)
- **Device / profile:** cloud, headless Chromium, phone profile at DPR 0.5, GL draws skipped, V8 profiler on, fake clock at 17 ms a frame
- **Scenario:** `?biome=earth&cityseed=5&saddlegun=off&shotbunch=16&shotruin=11:falling:22`. The second house needs `harness/fallSoldier.patch` (scratch build, never merge). Rumble starts at the card, the fall at f354, rubble at about f560. Three loads an arm, alternating.
- **Prior attempts:** never tried.
- **Rejection criterion:** none set before the run.
- **Result, the 3.5 s sink (ms, range of the loads):**

| | None | One | Two | One, #3559 | Two, #3559 |
| --- | --- | --- | --- | --- | --- |
| p50 | 7.4-9.1 | 7.5-10.4 | 9.0-11.2 | 6.4-10.1 | 6.1-7.0 |
| p95 | 9.4-13.2 | 10.6-14.4 | 12.8-16.1 | 9.6-14.2 | 8.2-10.3 |
| Longest | 19-23 | 25-37 | 31-38 | 22-39 | 21-28 |
| Draws, usual / most | 175 / 175 | 178 / 192 | 177 / 191 | 180 / 194 | 181 / 195 |

- **Sets are not comparable:** the #3559 set ran later and quieter (two houses on plain main in that set: p95 8.9-13.1). Compare inside a set only.
- **Fall frame:** 1 shader linked, the same one already linked at load. With a door open the tiles swap to the holed material; on Earth nothing else wears the plain one, so Babylon releases it. Fixed by a `warmShader` on it.
- **Before / after the fix, three loads each, alternating:** links in play 1 -> 0; first drawn frame 1428 / 1333 / 1302 -> 183 / 172 / 184 ms; fall frame CPU 21.0 / 27.7 / 23.6 -> 18.4 / 17.0 / 23.1.
- **The frame after:** 20 to 37 ms, unchanged: `openGroundOf` and the Scouts' roofs made again, cold code. In Node the ground is about 1 ms once warm. Once a fall; not filed.
- **Pixel work, software renderer, draws on (`PIX=`):** far off about +10%; 20 m in front of house 19 about 125-140 -> 170-200 ms, for about 1.5 s.
- **Wider suite:** `ci:fast` green. `perf:same` not run.
- **Harness lessons:** GL is muted, so a compile stall hides from the CPU numbers: unmute and time a real frame (`PIX=`). `PIX` steps the clock 17 ms four times, which moves later events 4 frames earlier each time. `fastForward(1)` draws nothing. On NullEngine a shader is only released at `engine.endFrame()`, not `scene.render()`.
- **Rollback:** revert PR #3567.
- **Next action:** David's phone capture on #3418; time #3426 and #3432 when they have a build.

### E38 — A Soldier searching a house (#3424)

- **Status:** measurement done; #3569 filed for a builder.
- **Commit:** `860b2bea` · **PR:** none
- **Device / profile:** as E37
- **Scenario:** `?bigger=waves&shotsoldier=119` on the scratch build: pilot upstairs in house 19, Soldier 3 m from the door, 15 Scouts outside; one blaster shot at f151 sets it off. Three loads, against the same crowd with no shot.
- **Prior attempts:** never tried.
- **Result (ms):** searching p50 6.9-11.1, p95 9.9-14.2, draws 171; nobody heard p50 7.5-8.7, p95 10.2-12.3, draws 159. Shot frame 67 / 102 / 75, of it the house map 32 / 59 / 41; the same shot with no Soldier 19 / 18 / 24.
- **Node, all 26 houses:** first map p50 32, p95 115, sum 1279 ms, building the inside included; wrecked map p50 5, p95 26.
- **Harness lesson:** a pose that asks for the house's ways itself warms the cache and hides the freeze.
- **Next action:** re-run when #3569 lands.

### E37 and E38 update — 2026-12-28

- E37: PR #3567 merged, kept.
- E38: PR #3577 (#3569) merged. Same scenario on `06a1e8d7`, three loads: the shot frame 36 / 58 / 28 ms (was 67 / 102 / 75), and the house map no longer shows in its profile. Searching afterwards p50 7.1-11.3, p95 11.1-17.3 over the whole run after the card. What is left in that frame is spread thin: the step about 10-13 ms, the first shot's sound. The old and new runs are from different sessions, so only the missing map is certain.

### E39 — The bigger Invid with a crowd (#3425, #3426, #3432)

- **Status:** closed on cloud CPU. Measurement only.
- **Commit:** `06a1e8d7` · **PR:** none
- **Device / profile:** cloud, headless Chromium, phone profile at DPR 0.5, GL draws skipped, V8 profiler on, fake clock at 17 ms a frame
- **Scenario:** scratch build with `harness/bigInvid.patch` (never merge): the pilot takes no harm, `shottrooper=40.1` and `40.3` add one or three Shock Troopers to a crowd of 16 in all, `40.5` is the crowd alone; `shotenforcer=45,crowd` against `45.5,crowd`; `shotroyal=40:roused` against `40.5:roused` (five Scouts only). `harness/bigRun.sh`, `bigSum.cjs`. Three loads an arm, alternating.
- **Prior attempts:** never tried.
- **Rejection criterion:** none set before the run.
- **Result (ms, one number a load):**

| | p50 | p95 | Longest | Draws, usual / most |
| --- | --- | --- | --- | --- |
| 16 Scouts, yard | 10.2 9.1 7.7 | 15.2 12.9 11.4 | 32 28 22 | 165 / 177 |
| 1 Shock Trooper, 15 Scouts | 10.2 7.9 7.0 | 14.7 12.0 10.2 | 46 33 29 | 167 / 176 |
| 3 Shock Troopers, 13 Scouts | 10.0 8.3 7.7 | 13.8 12.7 12.1 | 39 33 42 | 165 / 172 |
| 15 Scouts, street | 10.5 8.3 7.4 | 15.4 12.5 11.0 | 30 36 22 | 198 / 199 |
| Enforcer, 15 Scouts | 9.5 10.4 7.0 | 13.4 14.8 11.3 | 25 28 25 | 204 / 210 |
| 5 Scouts, street | 7.5 7.9 6.3 | 10.5 11.5 9.4 | 19 21 17 | 178 / 178 |
| Pink Battloid roused, 5 Scouts | 7.7 9.2 7.0 | 12.0 13.1 10.4 | 19 27 14 | 181 / 186 |

- **The machine sped up over the three rounds,** so compare inside a round (first, second, third number), not across.
- **Shaders in play:** 0, but for the Enforcer's beam (E40). **Long frames of their own:** the first climb-out (E41).
- **Not covered:** a real phone or graphics card; the beam bringing a house down with a crowd in view; a Battloid with a full crowd; the green Battloid (PR #3615); how a Soldier, a Battloid or a wave of Scouts is made as it arrives.
- **Next action:** those, the arrivals first: `soldierView.ts`, `royalView.ts` and `scoutView.ts` all make bodies when they first show.

### E40 — The Enforcer's beam builds a shader as it first fires (#3625)

- **Status:** open until merged. **Commit:** `06a1e8d7` · **PR:** #3630 · **Prior attempts:** E31, the same cause in the gaze light.
- **Device / profile, scenario:** as E39, `shotenforcer=45,crowd`.
- **Hypothesis:** the rods are compiled at scale 1 and drawn stretched → stretching them first takes links in play from 1 to 0. **Rejection:** any link left as the beam comes on.
- **Result:** links 1 1 1 -> 0 0 0, alternating. The stall itself was not caught: the link fell in a frame with GL muted.
- **Rollback:** revert the PR.

### E41 — A Shock Trooper's body made as it first climbs out (#3627)

- **Status:** open until merged. **Commit:** `06a1e8d7` · **PR:** #3631 · **Prior attempts:** never tried for this one; the Enforcer already does it.
- **Device / profile, scenario:** as E39, `shottrooper=40.3`, 400 frames. `harness/climbFrame.cjs` picks the frame.
- **Hypothesis:** copying the model takes 15-27 ms of that frame → three made at load takes it out. **Rejection:** a body still made in play, or no drop in all three pairs.
- **Result (ms):** 32.0 59.1 27.0 -> 18.0 13.7 14.3, alternating. Draws the same. The load's cost was not timed.
- **Harness lesson:** the body shows about 25 frames after the climb begins, not at its start.
- **Rollback:** revert the PR.

### E40 and E41 update — 2026-12-29

- PR #3630 and PR #3631 merged 2026-12-28. Both kept.

### E42 — Both Royal Command Battloids with a full wave (#3432)

- **Status:** closed on cloud CPU. Measurement only.
- **Commit:** `13d49f450` · **PR:** none
- **Device / profile:** as E39
- **Scenario:** scratch build with `harness/bigInvid.patch` (never merge). `shotroyal=40.6` is 16 Scouts, `40.1:green` the green one and 15, `40.2:roused` both with a Soldier and 13; `shotruin=near:rumbling` brings a house down at frame 340 or 354; `shotenforcer=45,crowd` with it. `harness/royalFight.sh`, `royalSum.cjs`. Three loads an arm, alternating, 420 frames.
- **Prior attempts:** E39 (the pink one with five Scouts).
- **Rejection criterion:** none set before the run; the budget is 16.7 ms p95.
- **Result (ms, one number a load):**

| | p50 | p95 | Longest | Draws, usual / most |
| --- | --- | --- | --- | --- |
| 16 Scouts | 4.7 5.2 5.1 | 6.4 8.1 7.3 | 8 10 11 | 202 / 202 |
| Green, 15 Scouts | 6.5 6.5 7.1 | 8.5 8.6 10.3 | 13 11 14 | 205 / 208 |
| Both, Soldier, 13 Scouts | 6.8 7.0 7.3 | 9.4 9.6 10.4 | 16 17 16 | 207 / 209 |
| The same, a house falls | 8.0 7.0 7.8 | 10.4 9.3 10.4 | 33 31 34 | 209 / 225 |
| 16 Scouts, a house falls | 5.8 5.8 5.1 | 8.5 8.1 7.1 | 20 23 22 | 205 / 220 |
| Enforcer firing, 15 Scouts, a house falls | 5.7 6.2 5.8 | 7.9 8.9 8.5 | 22 17 19 | 211 / 230 |

- **Shaders in play:** 0. **The longest frame** is the one after the fall: `openGround` made again for Scouts, for the Soldier's size, and `skyOf` for the fliers, all in one step. E37 found it at 20-37 ms with Scouts alone and filed nothing; same call here. Spreading the three over steps is the obvious try if a phone capture shows it.
- **Not covered:** a real phone or card; the beam itself bringing the house down (`shotenforcer=45.1,house`: one beam did not, in 560 frames).
- **Outcome:** #3432 closed.

### E43 — A Royal Command Battloid made as its wave sets out (#3716)

- **Status:** open until merged. **Commit:** `13d49f450` · **PR:** #3724 · **Prior attempts:** E41, the same cause in the Shock Trooper.
- **Device / profile:** as E39. **Scenario:** `at=yard&bigger=waves&wave=lull<n>`, the patch's own word: the lull before wave n+2 with 4 s left, so the wave sets out in play at frame 338 or 352. `harness/arriveAB.sh`.
- **Hypothesis:** the copy and `createRoyalRig` (71 of 123 ms in one profile) leave that frame if a body of each colour waits. **Rejection:** no drop in all three pairs.
- **Result (that frame / the next, ms):** wave 19 `118/22 129/22 121/19 -> 28/23 23/19 21/21`; wave 16 `82/21 64/17 65/19 -> 10/17 11/18 10/19`. The before loads alternated with a build that also made Soldiers at load (26 23 23, 13 10 10); the after column is the final code, run straight after.
- **Rejected half:** two Soldiers at load, wave 4: `19 20 19 -> 22 17 20`. Taken out. A wave of 16 Scouts with Bigger Invid off is 10 9 10: no need to make Scouts early.
- **What is left:** `soldierGround` 8 ms and `makeSky` 3 ms, first use of each ground map.
- **Load:** time behind the card 4.3-5.4 s before, 4.2-4.7 s after, nine loads each.
- **Harness lessons:** an unminified build needs `tools/budget/boot-chunk.json` raised in the scratch copy. `ci:fast` took 15 min on this cold container. Never fetch `decision-media`: read `perf/main.jsonl` through the contents API.
- **Rollback:** revert the PR.

### E43 update — 2026-12-29

- PR #3724 merged 2026-12-29. Kept.

### Trend note, 2026-12-29

- Reviewed through `7811a1c0`: draws 329, meshes 188, flat, nothing flagged. p95 3.0 to 8.0 s, the runner groups again.

### E44 — What merged since `13d49f45`, on Earth

- **Status:** closed on cloud CPU. Measurement only.
- **Commit:** `f483dbfb` against `13d49f45` · **PR:** none
- **Device / profile:** cloud, headless Chromium, phone profile at DPR 0.5, GL draws skipped, V8 profiler on, fake clock at 17 ms a frame, two loads side by side
- **Scenario:** `harness/earthFirsts.sh`: `ride` (ride, brake, armour, jump, salvo, with `bootdrop=on&brakeslide=on`), `end` (Victory, Finish, credits, skip), `four`, `pull` (flower, `flowershelter=on`), `door`, `mine`. One load each, a scan.
- **Result:** shaders in play 0 in all. p50 / p95, before -> after: ride 7.5 / 13.3 -> 7.9 / 13.1, wave four 6.3 / 10.2 -> 6.2 / 11.9, flower 6.6 / 11.6 -> 6.5 / 13.1, door 7.4 / 11.7 -> 7.2 / 13.2, mine 6.0 / 10.0 -> 7.1 / 11.6. The credits (new) 5.3 / 9.2, longest 25 ms as they open. p95 in that scan was one load each way.
- **Two more pairs each** (p95, before -> after): flower 12.3 10.2 -> 12.3 11.9, door 10.2 12.9 -> 10.2 11.6, mine 10.9 12.3 -> 11.4 11.7, wave four 8.8 10.1 -> 9.5 9.5. The ranges overlap: no regression.
- **First uses, the same in both builds:** first blaster shot 40 ms, spread thin (step 10, sounds 6, drawing 6); first mine in the hand 28-32 ms, its model made as it shows; first salvo, E45.
- **Not covered:** the paint is a longer pixel shader on the Cyclone and its armour, so it costs the graphics card only, and no real phone has drawn it. The new sounds' decoding.
- **Harness lessons:** a run takes its first step at frame 117, and keys before it do nothing: lead with 100 frames. `@selector` in a PLAN clicks. The last frame is unmuted: leave it out.
- **Next action:** the first shot (27-40 ms) and the first mine (28-55 ms) of a run.

### E45 — The armour's first salvo plans a house's furniture (#3800)

- **Status:** open until merged
- **Commit:** `f483dbfb` · **Ticket:** #3800
- **Device / profile:** as E44
- **Scenario:** `earthFirsts.sh` `ride`, frame 394, where the salvo leaves; `town` for the ride alone. Pairs run side by side.
- **Prior attempts:** E27 (the drawn furniture), E38 / #3577 (a Soldier's house map). Never tried for missiles.
- **Cause:** `missileWay` goes in at open doorways through `FootWorld.near`, which wants the furniture. `warmAround` planned it only for a pilot on foot within 30 m, and never the shop fixtures. House 18, 77 m off and held, took 19-21 ms.
- **Rule, set in #3800 before measuring:** salvo's frame at least 30% shorter in the middle load, no other frame longer and p95 no higher, beyond the spread.
- **First version** (called beside `warmAround`'s old place and in `biome.ts`), six pairs: salvo 30.0 33.6 28.5 36.2 25.5 30.9 -> 10.8 13.2 14.4 12.8 12.4 15.5. p95 11.6-13.4 -> 12.3-13.8, higher in 5 of 6. Three pairs were planned; three more were added because p95 was unclear.
- **Final version** (in `allInsides.frame`), three pairs:

| | Salvo's frame | p50 | p95 | Longest other |
| --- | --- | --- | --- | --- |
| Before | 34.7 30.3 31.9 | 7.2 6.9 7.2 | 12.6 11.8 11.7 | 19 20 24 |
| After | 11.4 11.7 16.1 | 7.5 7.2 7.5 | 12.3 11.9 11.6 | 20 18 18 |

- **Visual evidence:** last pictures byte-identical in 6 of 9 `ride` loads after the change and 2 of 2 `town`. The two looked into differ by 11 and 151 pixels of 86,520, by at most 7 of 255: the harness clock moves with real time inside a frame, and the drawn position differs by 1 cm. Two "before" town loads differ from each other by the same 1 cm.
- **Not covered:** a real phone; a house past 110 m (not held, built whole on demand); Macross City, left as it was but for shop fixtures near a pilot on foot.
- **Rollback:** revert the PR.

### E45 update — review passed, 2026-12-29

- PR #3803: every `ci` and `visual` check green, independent review passed with no blockers. Merge not yet confirmed.
- **Follow-up 1, a test that proves less than its name:** `warmEarth.test.ts` says "shop fixtures and all", but the town's one shop is 156 m from its rider, past the 110 m held. With the shop part of `warmAround` disabled it still passes. The code is right (the reviewer checked it beside the shop). Move the rider there.
- **Follow-up 2, a gap:** `floorsAt` plans only floors near the rider's height. At 8 m up, none of the 16 held houses is planned, so a house first reached while the armour is high can still stall the salvo's frame. On Earth, plan every floor.
- **Not timed:** a salvo straight after a long boost. On low power nothing is planned above 40 m/s, and the Cyclone's boost reaches about 56.

### E45 update — kept, merged

- PR #3803 merged as `9ae6a80d` (2026-12-29T13:24:56Z), #3800 closed. The two follow-ups above need a ticket of their own.

### E46 — Every floor of the held houses planned on Earth (#3810)

- **Status:** open until merged
- **Commit:** `8df5acee` · **PR:** #3856 · **Ticket:** #3810
- **Device / profile:** as E44; pairs side by side
- **Scenario:** `earthFirsts.sh` `ride`, and a new scene `high` (salvo 18 frames after a jump, straight out of the armour change).
- **Prior attempts:** E45, whose review found both gaps.
- **Hypothesis:** `floorsAt` leaves out floors away from the rider's height -> plan them after the near ones, in the same time share.
- **Rejection criterion:** the ride's salvo frame, longest other frame or p95 worse than main beyond the spread. (Written down here after the builds, before the pairs were read; not posted first.)
- **Before / after**, `ride`, three pairs (ms):

| | Salvo's frame | Longest other | p50 | p95 |
| --- | --- | --- | --- | --- |
| Before | 17.4 12.6 12.1 | 24.2 25.9 19.3 | 7.0 7.0 7.0 | 11.9 12.5 12.7 |
| After | 12.1 13.6 12.9 | 16.7 20.5 19.4 | 7.2 6.9 7.5 | 12.7 12.7 12.2 |

- `high`, one pair: 23.7 -> 26.1. No gain: the houses there were planned before the jump. The gap needs a house first reached while high, which no browser run here covers. The unit test does.
- **Shop test:** the rider now stands beside the town's shop. With the shop part disabled the test fails.
- **Rollback:** revert the PR.
- **Next action:** the first blaster shot and the first mine in the hand (E44).

### E46 update — kept, merged

- PR #3856 merged as `88b87f1d` (2026-12-29T23:13:19Z), #3810 closed. Independent review passed with no findings.

### E47 — PR #3902: the boot's JS in 4 files, not 205 (#3896, red main)

- **Status:** open until merged. Measurement only; a builder's PR.
- **Commit:** `b480507b` against `88b87f1d` · **PR:** #3902
- **Scenario:** `npm run budget`, both builds at once; then `budget:return --no-draw --visits 1` (HTTP/2) on its `phone` and `budget` lines. Return visit: a real release, `43f8a2a5` to `88b87f1d`, with and without the grouping (grouping patched onto `43f8a2a5`).
- **Prior attempts:** E10-era budget work only; joining the boot's chunks never tried.
- **Result, time to fly:** budget 72.4 -> 58.0 s (323 -> 117 requests, 9.47 -> 9.19 MB), one run each. Same line over HTTP/2 57.4 -> 55.6 s, one load each. Phone line 10.6 10.4 -> 10.8 10.3 s. After a release 9.05 -> 8.9 s, 0.89 -> 0.98 MB; next visit 8.1 -> 7.7 s, one load each.
- **Lesson:** `npm run budget` serves HTTP/1.1 and overcharges for file count. Asked Keel to serve HTTP/2 there (thread 5bc96134). Once #3902 merges its limit has about 14 s of slack.
- **Not covered:** the live site, a real phone.
- **Its red `visual 1/3`:** `city-roofs`, props not settled after 8000 ms, picture matching. Side by side here, main missed the same limit. Tower asked to re-run it (thread 28476ade).
- **Next action:** once merged, confirm time to fly on main.

### E48 — PR #3851: plants and rocks on Earth (#3407)

- **Status:** closed on cloud CPU. Advice on an open PR.
- **Commit:** `88579bdb` against `43f8a2a5` · **PR:** #3851
- **Device / profile:** as E44, pairs side by side. `harness/prPair.sh`, scenes `town` and `salvos` (16 Scouts); `prPairSum.cjs`.
- **Result (ms), base -> PR:** town p50 8.8 7.9 9.9 -> 9.1 7.6 9.9, p95 15.1 13.0 16.2 -> 16.1 13.4 16.3, draws 172 -> 165. Salvos p50 12.1 11.0 13.0 -> 12.0 10.9 13.1, p95 18.3 18.5 20.9 -> 18.1 17.2 21.2, draws 189 -> 184. Shaders in play 0. One 62 ms frame in one PR ride, 23 ms of it garbage collection.
- **Not covered:** the graphics card (+176k triangles in town, the PR's desktop count).
- **Harness lesson:** `perf:city --poses earth-homes` or `--query biome=earth` silently opens Macross City. Identical counts in every row are the sign. It cannot count Earth's triangles as it stands.
- **Next action:** Salvos' p95 is over 16.67 ms on both sides under a shared machine; time it alone.

### E47 update — merged and confirmed on main

- PR #3902 merged 2026-12-30 01:13Z. `npm run budget` on `45b8f426`: 58.5 s to fly, 9.28 MB, 126 requests (58.7 s at `b47c0eb8`). No creep over 40 merges.

### E49 — PR #3973: the arm blade (#3817)

- **Status:** closed on cloud CPU. Advice, posted at 09:23:12Z, 46 s after the PR merged.
- **Commit:** `fc911271` against `5475c340` · **PR:** #3973
- **Device / profile:** as E44, pairs side by side. `harness/pairOne.sh` with PLANX `lead:119,x:4:+KeyX,armour:64:-KeyX,go:188:+KeyW:+ShiftLeft,cut:20:+KeyQ,past:60:-KeyQ`, `shotbunch=1&armblade=on`.
- **Result (ms), base -> PR:** p50 10.7 10.6 11.9 -> 11.0 10.3 12.2, p95 16.0 15.6 17.7 -> 16.3 15.6 17.8, draws 161 160 160 -> 159 161 159. Shaders in play 0. Load 1 used a shorter lead.
- **Not covered:** the cut clearly landed in 1 of 3 loads; the arc's fill on a graphics card; a crowd.

### E50 — What merged `88b87f1d` to `45b8f426`, on Earth

- **Status:** closed on cloud CPU. Measurement only.
- **Scenario:** `pairOne.sh` `town`, `four`, `ride` side by side, `salvos` one at a time; 3 loads each way.
- **Result, p95 (ms), before -> after:** town 16.3 17.1 17.4 -> 16.7 16.4 18.7; four 12.1 11.1 15.1 -> 12.4 9.6 16.9; ride 18.4 18.2 18.2 -> 17.5 19.6 18.9; salvos alone 17.6 17.2 18.0 -> 17.4 17.1 20.3. Draws level. Shaders in play 0. Allocation in play level at about 1.6 MB a frame. No regression in frame times.
- **Salvos alone** still sit just over 16.67 ms at p95 on both builds, with the V8 profiler on.
- **Heap:** `harness/loadAlloc.ts` (live heap after a forced collection, Earth ready behind the card) reads 146 MB before and 166 after, within 0.5 MB in 3 of 3 loads: a far steadier number than any time. Bisected in 7 builds: 147 at `92b45d0e`, 164 at `9c1646d6` (#3884).
- **Seen with it:** the big collection after loading landed in play in 5 of 13 loads (35-56 ms), 0 of 12 before.

### E51 — Skinned copies keep their points (#3976)

- **Status:** open until merged
- **Commit:** `45b8f426` · **PR:** see the update below · **Ticket:** #3976
- **Prior attempts:** never tried.
- **Cause:** `Mesh.clone` and the glTF loader call `refreshBoundingInfo(true, true)`; with a skeleton Babylon stores a Vector3 per vertex in `_positions` for picking. 21 MB before #3884, 36 after. Nothing in src picks.
- **Rule, on #3976 before measuring:** live heap down at least 20 MB in each of 3 loads, frame times no worse beyond the spread, pictures the same.
- **Result:** live heap 166 166 168 -> 131 132 132 MB. p95 over 6 pairs each: town 16.8 17.5 16.2 17.0 18.6 17.0 -> 19.3 16.0 17.4 17.1 16.0 17.9; ride 19.0 17.1 18.0 18.8 19.5 18.9 -> 19.8 17.3 19.0 19.7 18.8 18.4. The first 3 pairs each leaned against the fix (5 of 6), so 3 more were run with the launch order swapped: level.
- **Visual evidence:** last picture byte-identical to one of main's in 10 of 12 loads; main's own loads differ the same way.
- **Not shown:** a shorter collection (32, 38 ms against 35-62). No real phone.
- **Rollback:** revert the PR.
- **Next action:** the rare long frame at 209-211 in `town` and `ride`: 230 and 275 ms (town), 193 ms (ride). One house's furniture planned in one piece (`fits`, 50-90 ms) plus 75-100 ms of young-generation collection in the same frame. Repeat `town` 12 times on main and on `88b87f1d`, alone; if it repeats, split the plan into smaller steps or make `fits` allocate less (it is the largest allocator while loading too, 171 MB).

### E51 update — PR open

- PR #3983, opened 2026-12-30. `ci:fast` and the build pass; CI and `visual` pending.

### E51 update — merged

- PR #3983 merged 2026-12-30 about 10:12Z, all checks green, `visual` included. Still to do: read 131-132 MB of live heap on main (`harness/loadAlloc.ts`), then mark it kept.

### E51 update — kept, 2026-12-30

- Live heap on main `3314c7b32`: 135 MB (131-132 expected, 166 before). Kept. Its suspect, the rare long frame, is closed by E52.

### E52 — PR #3977 (Earth city 2.5x), and the frame a house falls (#3999, thread 5b234487)

- **Status:** closed on cloud CPU. Measurement only; #3977 merged during the run.
- **Commit:** `3314c7b32` against the same with #3977 merged in (`5af75329`).
- **Device / profile:** cloud, headless Chromium, phone profile at DPR 0.5, GL draws skipped, V8 profiler on, fake clock 17 ms a frame, two loads side by side. Unminified builds (a scratch Vite config without the boot guard), so profiles name functions.
- **Scenario:** `harness/oneE52.sh` `town` and `fall` (`shotruin=near:falling`, 16 Scouts), 3 loads each.
- **Town, main -> PR (ms):** p50 14.8 13.8 13.1 -> 16.2 14.2 14.2; p95 24.3 21.0 20.2 -> 23.7 20.7 20.5; draws 165 -> 205; triangles 428k -> 423k.
- **Fall:** p50 21.1 14.2 14.7 -> 21.3 14.5 14.9; p95 29.6 20.8 21.3 -> 32.0 22.3 22.7; draws 182 -> 211.
- **The fall itself:** two long frames in a row. f354, the house comes down: 50 36 34 -> 83 46 56. f355, the Invid maps are made again (`skyOf`, `openGround` in it): 43 36 49 -> 72 46 55, of which the maps 13.6 10.7 13.0 -> 13.8 13.1 15.4.
- **Live heap (`loadAlloc.ts`, one load each):** 135 -> 149 MB.
- **Not covered:** a different house falls in each town; a garage door opening; a graphics card.
- **Harness fault found:** `streetRun.ts` capped `performance.now` at 32.9 ms past a frame's start. Work under a time budget that began later than that never ended. In all 6 loads with a 465-896 ms frame checked, `warmAround` began 48-197 ms into it. This is very likely E50/E51's suspect at f209-211 too. Fixed in `harness/streetRun.ts`; any older one-frame `warmAround` or `planOfficeWithin` finding from this harness is doubtful.
- **Next action:** split f354 (what else is in the house's fall), then spread the map rebuild over frames.

### E53 — What the plants cost at wave 11 (#3414, thread 5b524dd6)

- **Status:** closed on cloud CPU. Measurement only.
- **Commit:** `3314c7b32`; the other arm leaves `nature/` items out of the drawn props, still in the world.
- **Scenario:** `oneE52.sh` `w11`: `at=chase&wave=11`, 2,400 frames for the wave to land, then 330 into town. 2 loads each.
- **Into town, with -> without:** p50 19.3 19.0 -> 17.7 18.4; p95 29.8 34.6 -> 30.7 31.9; draws 152 -> 121; triangles 403k -> 353k. **Outside, landed:** p50 13.6 13.2 -> 13.1 12.6; draws 112 -> 88.
- **Dead end:** the first try took the plants out of the world. The Invid then stood elsewhere and more of them were in view in one arm, which read as 1-5 ms. Thrown away.
- **Reading:** the builder's count (23 draws outside) is right, but the plants are not why wave 11 misses 60.
- **Next action:** split the wave 11 town frame by function: drawing about 9 of 18 ms, the step about 3.

### E54 — Props out of every view are not drawn (#4028)

- **Status:** open until merged
- **Commit:** `3314c7b32` · **PR:** #4035
- **Prior attempts:** never tried.
- **Hypothesis:** `InstanceSet` marks every item always active -> a sphere round each instance and `isInFrustum` per camera should cut draws at least 5%.
- **Rejection criterion (on #4028 first):** under 5% in any load, times worse beyond the spread, or any picture different.
- **Before / after:** town draws 165 164 164 -> 106 106 98, p50 17.5 17.5 16.2 -> 17.1 17.5 14.8, p95 28.5 28.3 25.5 -> 28.2 26.8 23.3. Wave 11 into town, 5 loads: draws 152 -> 118, p50 20.1 17.8 19.6 19.6 19.7 -> 19.8 17.5 18.9 18.5 18.1, p95 32.6 31.7 31.7 31.9 31.9 -> 32.4 27.7 30.7 29.1 29.0. Outside: draws 112 -> 94, times level. The check costs about 0.1 ms a frame. Shaders in play 0.
- **Visual evidence:** `harness/sameCull.ts`, clock stopped, cull on and off in one page: 0 pixels changed in 8 Earth poses (89%+ compared) and 3 city poses (under 4% compared, so CI's `visual` decides there).
- **Not covered:** the graphics driver's share, a real phone.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge and lower draws on the trend. Then upload only the instances in view (fewer triangles), and look at other always-active sets.

### E52 update — the clock fault confirmed, 2026-12-30

- Tested alone: a 4 ms budget begun 60 ms into a frame ran past 500 ms on the old clock (stopped by hand) and 4.0 ms on the new one. The old one also ran backwards after a long frame; the new one does not.
- Wave 11 on main with the new clock, 4 loads: longest frame 98 91 108 108 ms, `warmAround` at most 15 ms in a frame (`harness/warmSlices.cjs`). With the old clock 7 of 10 main loads had no 400+ ms frame either, and in these 4 it never began late, so the loads alone prove nothing: the test above does.
- **New lead, not reproduced further:** a frame of 91-108 ms in all 4 loads (f1592-1783) is a Soldier's body made as it first shows: `bodyFor` in soldierView 84 of 108 ms, most of it `createSoldierRig`, which reads the model's vertices to find each joint's ends (soldierMoves.ts, `ends`). E43 rejected making it at load when its frame read 19-20 ms, so find out first why it now reads five times that. Working the ends out once per model, not per body, was never tried.

### E54 update — checks green, 2026-12-30

- PR #4035 at `07f3d902`: every `ci` and `visual` check green, no conflict. Merge not yet confirmed.

### E54 update — merged, 2026-12-30

- PR #4035 merged as `21f88a7e` (17:42:21Z), #4028 closed. Still to do: read lower draws than 328 on the trend at or after that commit, then mark it kept.

### E55 — The bodies a wave makes as it arrives (E52's lead)

- **Status:** open until merged
- **Commit:** `951bd799` · **PR:** #4139 (#4134)
- **Prior attempts:** E43 made two Soldiers at load for wave 4: rejected, `19 20 19 -> 22 17 20`. Different here: the rig's corner search is remembered per file, the wave is 11, and Scouts are tried too.
- **Predeclared:** profiler OFF, 3 loads an arm, two side by side, `land:1900` of `at=chase&wave=11`. Arms: main; one Soldier waiting with its rig remembered (S); S and 8 Scouts waiting (SC). **Rejection:** an arm is kept only if both the longest frame and the count of frames over 16.67 ms in the arrival window fall in all three pairs, and the wait behind the card does not grow beyond its spread.
- **Amended before the final arm (2026-12-30 23:10Z):** wave 11 brings two Soldiers and ten Scouts, so S and SC were too few. Final arm F: two Soldiers and sixteen Scouts waiting (the most `waveCounts` ever asks for). The window was too wide and one SC load ran on a slow stretch of the machine (p50 10.1 against 8.4), so the count is now taken from the first body shown to the last (draws 78 to 94, the same steps in every build). Same rejection rule, fresh pairs.
- **Reproduced:** 2 profiled loads on main: the first body frame 131 and 120 ms, of it the Soldier's corner search 80 and 71, its model copy 33 and 27; six later frames of 23-77 ms each copy one Scout.
- **Before / after (arm F, `harness/arriveWave.py`):**

| | main | F |
|---|---|---|
| Longest frame (ms) | 106 115 124 | 13 14 15 |
| Frames over 16.67 ms | 7 7 7 | 0 0 0 |
| Median, whole run (ms) | 7.7 7.4 7.9 | 7.8 7.3 7.9 |
| Wait behind the card (s) | 12.7 11.3 10.6 | 11.1 11.2 11.6 |
| JS heap at the end (MB, noisy) | 201 192 198 | 178 198 191 |

- **Earlier arms, too few bodies:** S longest 36 37 43, SC 40 37 42, against main 111 110 122. SC's third load ran on a slow machine and failed the count as first written.
- **The card waits:** with both files held back 25 s (`harness/lateRun.ts`, `LATE=25000`), the ready pass took 24.9 s. At 5 s the test proves nothing: the load is longer than that anyway.
- **Visual evidence:** `shot earth-soldier-point`: main against itself 366 px of 921,600, main against the fix 268 and 313. One pose, desktop size. CI's `visual` decides the rest.
- **My mistake on the way:** a filter that began at frame 1650 hid the long frame at f1600 and f1618, and I read that for a few minutes as "the profiler inflates it". It does not: 94-124 ms with it off, 120-131 with it on.
- **E43's rejected half** (Soldiers at load, wave 4) was right for its frame, 19-20 ms; why that one did not show this cost is not explained.
- **Not covered:** a real phone, a graphics card, waves other than 11.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge. Then the rest of the wave 11 town frame (drawing about 9 of 18 ms), and the frame a house falls (E52).

### E54 update — kept, 2026-12-30

- Trend draws read 328 through `d5cb9c29` and 287 from `21f88a7e` (its merge) on; active meshes 190 to 161. Kept. Trend reviewed to `53d7fa1e`: draws flat at 287, no flags.

### E55 update — kept, merged

- PR #4139 merged as `d70c6c42` (2026-12-31T00:07:24Z), every `ci` and `visual` check green. Kept. Main itself not re-timed.
- The full local `ci:fast` failed one test by timeout under load: `saddleGun.test.ts`, brings down no dead car, 35 s against a 30 s limit. Alone it takes 22 s and passes. Watch it for false reds.

### E56 — Getting into a car compiles its shadow shader (#4186)

- **Status:** open until merged
- **Commit:** `7de32bbf2` · **PR:** #4192
- **Device / profile:** cloud, headless Chromium, phone profile at DPR 0.5, GL draws skipped, readable build, fake clock 17 ms, two loads side by side.
- **Scenario:** `harness/cars.sh <dist> getin <rep>`: city 5, the pilot by car 214, F after 120 frames.
- **Prior attempts:** never tried. Same family as E19, E23, E31, E37, E40.
- **Hypothesis:** the driven car's caster (#2766) copies the car model whole. Babylon adds `VERTEXCOLOR` to a `ShaderMaterial` for any mesh that carries colours, so the hull's depth shader is built twice. Positions and triangles alone should link nothing.
- **Rejection criterion (on #4186 first):** any changed load still links; the longest frame of getting in no better; the shadow differs from main by more than main from itself.
- **Before / after, 8 loads a side, no profiler:** links 1 in 8 of 8 -> 0 in 8 of 8. Longest frame 39 28 38 39 28 38 38 33 -> 42 23 24 25 26 28 30 38 ms, better in 6 of 8 pairs; the ranges overlap. Upload in that frame 1.5 -> 1.1 MB. Four pairs were planned; four more were added because one pair did not improve.
- **Visual evidence:** `car-ram-burning` from beside the car, in sunlight, 2 loads a side: 0 of 921,600 px differ. Over a 60-frame strip one load a side matched exactly; the other changed build's load differed in one panel, in a building's shadow behind the car, not the car's.
- **My mistakes on the way:** the ticket first named `useVertexColors`, which this kind of material never reads; the first version of the test could not see the second shader and passed on main. `car-seat-side` stands in a building's shade, so it proves nothing about the car's own shadow.
- **Not covered:** a real phone's compile time for it; getting into another player's car.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge, then E57's lead below.

### E57 — The night's merges on Earth, and what is in the frame a house falls

- **Status:** closed on cloud CPU. Measurement only.
- **Commit:** `d70c6c427` against `7de32bbf2` (24 PRs). Same settings as E56.
- **Scenario:** `harness/oneE56.sh` `w11` (wave 11 lands, into town, a salvo at f2251 that brings a house down at f2275-2276) and `salvo` (16 Scouts).
- **Whole run, no profiler, 3 loads (middle):** w11 p50 4.9 -> 4.9, p95 10.7 -> 11.2; salvo p50 12.2 -> 12.3, p95 20.1 -> 19.8. 0 shaders in play. In the profiled pair, wave 11 draws were the same in every phase.
- **The Invid colony's senses (#4052 to #4059) are not in play:** only tools put them on a run.
- **The fall frame, a suspect not reproduced:** the first 3 unprofiled pairs all read worse (39 35 36 -> 202 43 104 ms). Six fresh pairs: 50 42 46 45 51 34 -> 59 50 44 39 47 59, worse in 3 of 6. The 202 and 104 are unexplained; they were not profiled.
- **What is in that frame, both builds:** the Invid's map made again (`skyOf`, 8-15 ms), first asked for by `thrustView`'s floor in the same frame; one shoved car's first draw (`InstanceSet` in `driveView`, 4-13 ms); drawing about 17 ms.
- **Lead:** `driveView` disposes and rebuilds the whole "Driven cars" set, with fresh geometry copies, whenever its list of cars changes. One car cost 4-13 ms, so a street of shoved cars should cost more each time: not measured, no scene here had two loose cars. Try keeping the groups and adding only a new kind's (mind `left`, which changes the material).
- **Machine note:** this container is faster than the last pass's (w11 p50 about 4.5 against 7.7 ms). Compare only within a run.
- **Trend:** reviewed to `b7b6fec9`. Draws 287 -> 288 from `01ca507e` (#4153, Battloid takes aim). p95 flags are single slow runners.

### E56 update — kept, merged

- PR #4192 merged as `343b46a9` (2026-12-31T07:43:39Z), every `ci` and `visual` check green, #4186 closed. Kept. Main itself not re-timed.

### E58 — Falling glass reads every long kerb (#4268)

- **Status:** open until merged
- **Commit:** `47980f8cd` · **PR:** #4270
- **Device / profile:** cloud, headless Chromium, 640x360, GL draws skipped, readable build, fake clock 17 ms, both builds side by side.
- **Scenario:** `harness/oneE58.sh <build> barrage card <rep>`: the nightly's Destroid barrage, city 5. Chosen because the first night on David's PC (`9f265f497`) put it over target: p95 work 15.9 ms (14.7-17.8).
- **Prior attempts:** never tried. Same family as E5 and E12 (floor scans), which this grid replaced.
- **Hypothesis:** `floorIndex` lists boxes over 200 m to a side as "huge" and reads them on every query. 69 city kerbs (200-665 m to a side, 1-3 m wide) are on it; a cell's middle count is 2. Choosing by area should cut the shards' floor queries by at least a third.
- **Rejection criterion (on #4268 first):** any answer differs, the share does not fall by a third, or the index costs more to make.
- **Before / after, 4 pairs, no profiler, frames 70-219, ms:** p50 41.2 37.3 42.4 40.2 -> 39.0 34.9 39.7 36.5; p95 66.8 55.9 74.4 74.9 -> 63.5 52.7 69.8 66.3. Lower in 4 of 4 for both; loads of one build spread wider than the gain. Floor queries in 2 profiled pairs: 4.05 4.29 -> 1.35 1.15 ms a frame. Longest frame no better (160 and 194 ms once, one each side, unexplained).
- **Tried first and dropped:** keeping each box's reach beside it in the grid, to skip `reachOf`'s look-up: only about 13% faster a query.
- **Weakness:** the kills fall on different frames from load to load, since the run's clock waits for the card and the script did not (E59).
- **Not covered:** David's PC; the nights will show it.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge, read the barrage on the next nights.

### E59 — The nightly fights ran without the loading card (#4269)

- **Status:** open until merged
- **Commit:** `47980f8cd` · **PR:** #4273
- **Scenario:** 16 Scouts, armour on, a salvo (`harness/oneE58.sh base fight card|nocard 1`), one load each, 11 kills in both.
- **Result:** shaders linked after the first 20 frames: 11 with the card off, 1 with it waited out. The PC's longest frames there (23.6 armour on, 22.3 salvo, 23.4 missiles landing) are on the same moments.
- **My mistake:** the first card-on run pressed its keys while the card was fading, so no fight took place, and its 0 went on #4269. Corrected there. The run's clock starts when `data-card` is `open`: wait for that, not for `data-biome-ready`, before any keys. Older card-on harness runs should be read with that in mind.
- **Change:** `measure.ts` steps until the card is open; `SET_VERSION` 2. All five fights play through in the cloud, and two loads of the Scout fight gave the same play hash. The card takes about 135 frames to open; in software that passes the 60 s limit for the barrage and space, so raise WAIT_MS when trying it here.
- **Lead:** the 1 left is a shadow depth shader built with `VERTEXCOLOR` on the salvo (E56's family): find which caster carries vertex colours.
- **Trend:** reviewed to `80d415af`. Draws flat at 288. One p95 flag (`058c0be7`), a slow runner.

### E58 and E59 update — kept, merged

- PR #4270 merged as `337a3dd8` and PR #4273 as `8af12f77`, both 2026-12-31. David's PC has not run a night with either yet.

### E60 — Scorch mark PR, sunset, gas pumps, New Veritech on `8afa18a12`

- **Status:** no-change (measured only) · **Commit:** `8afa18a12`; PR #4324 at `d5ca332e1`
- **Device / profile:** cloud, headless Chromium, phone page at DPR 0.5, GL draws skipped, readable build, fake clock 17 ms, both sides of a pair side by side, loading card played out.
- **PR #4324** (merged later the same hour), 3 pairs each: alone p50 13.7 14.8 13.8 -> 14.1 14.7 13.8, p95 20.1 21.1 21.7 -> 22.9 23.5 21.8; with a wave p50 16.9 17.4 16.5 -> 17.1 17.3 16.8, p95 26.9 24.4 26.3 -> 25.4 27.7 26.9. After the mark is laid, p95 with a wave is lower in 3 of 3. Laying it: under 1 ms, once.
- **Sunset:** 5 shadow steps in 3 loads, each one frame, +49 to 52 draws, 7.0-10.7 ms.
- **Gas pumps:** 3 loads that blew: p50 +0.4 to +1.5 ms, longest frame of the blast 31, 22, 42 ms, 0 links.
- **New Veritech on against off,** 3 clean pairs: p50 17.5 17.5 16.3 -> 16.0 15.9 15.1, draws 320 -> 229; but 5 shaders in play in every load. That became E61.
- **My mistakes:** the first gas and jet plans pressed their keys before the card opened or used the wrong key (forms change on X, not G); the loads were thrown out. The gas shots still miss in about half the loads: check the draws rise before counting one.
- **Trend:** reviewed to `9ae734bf`. Draws flat at 288. One p95 flag (`93d5577b`), a slow runner.

### E61 — The New Veritech builds shaders as it changes form (#4325)

- **Status:** open until merged
- **Commit:** `8afa18a12` · **PR:** #4329
- **Scenario:** `harness/jetGasSun.sh <build> jet on <rep>`: city 5, chase, Fighter to Guardian to Battloid.
- **Prior attempts:** never tried on this craft. Family of E31, E40 (uneven scale) and E19 (warm behind the card).
- **Hypothesis:** `partSwap` stretches a part unevenly only while it changes over, and Babylon builds a second shader for that. Keeping every part a hair uneven, known before the load asks, should build none in play.
- **Rejection criterion (on #4325 first):** any changed load still builds such a shader after the card; the longest frame no better over four pairs; the craft looks different at rest.
- **Step 1, uneven always:** 5 -> 1. Rejected by the first criterion.
- **Step 2, a stand-in for the hidden parts' paint (`warmShader`):** still 1. The stand-in was drawn, but the late shader belongs to the canopy's refraction pass, which sets image processing by post process and draws only the craft's own parts.
- **Step 3, the stand-ins in that pass's list during the warm frames:** 0.
- **Before / after, 4 pairs, no profiler, frames 128 on, ms:** links 5 5 5 5 -> 0 0 0 0; longest frame 132 139 142 138 -> 55 52 55 50; p99 75 78 89 57 -> 38 40 46 43; p95 28.7 29.5 31.8 29.2 -> 24.6 25.1 26.7 26.3; p50 15.3 15.5 15.6 16.0 -> 15.7 15.9 15.3 16.5 (level). Nine more shaders behind the card (57 -> 66).
- **A false alarm worth knowing:** mean draws looked about 10 higher. The harness clock runs with real time inside a frame, so main's freezes push its animation about 24 frames ahead. With `FROZEN=1` all 317 frames draw the same count.
- **Not covered:** a real phone; other players' New Veritechs changing form (same shaders, so expected to gain, not run).
- **Rollback:** revert the PR.
- **Next action:** confirm the merge, then E62.

### E62 — The armour's first salvo builds a shadow shader (lead from E59)

- **Status:** open, cause found, nothing changed
- **Cause:** 2 of 2 loads name it: the mesh `Cyclone missile panels` (parent `pack`), drawn into the fine shadow map with the rig's `City shadow hull` material. It carries vertex colours, so Babylon adds `VERTEXCOLOR` and builds that material again, in a 34-41 ms frame.
- **Next action:** try the smallest of: a caster of its shape alone (E56's way), or warming the hull material once with a coloured mesh, which would cover every coloured caster to come.

### E62, update — the salvo's shadow shader, fixed (#4416)

- **Status:** kept (PR #4421, merged 2027-01-01 09:48Z) · **Commit:** `052b06230` against `050a532fd`
- **Hypothesis:** Babylon's `ShaderMaterial` adds `VERTEXCOLOR` for any mesh with colours, so one coloured triangle on `City shadow hull` (`warmShader`) makes that shader behind the card and covers every coloured caster to come.
- **Rejection criterion (on #4416 first):** a shader built after the card in any changed load, the frame no shorter in any pair, or a changed picture.
- **Before / after, 4 pairs, no profiler:** links 1 1 1 1 -> 0 0 0 0; frame 247 28 32 30 28 -> 24 28 23 24 ms; p50 19.2 19.1 18.8 18.8 -> 19.5 19.4 19.1 19.0 (level); p95 33.8 28.3 31.5 26.3 -> 31.6 28.1 31.0 28.0 (level). Shaders behind the card 72 and 72.
- **Visual evidence:** `FROZEN=1`, frames 252 and 270, both builds side by side: 0 pixels differ. Two loads of main run at different times do differ, so compare only loads run together.
- **Small gain:** the frame is still over 16.7 ms on cloud CPU. The salvo itself is the rest of it.
- **Rollback:** revert the PR.

### E63 — PR #4414 (black Battloid) and merged #4379 (chips off a hit Invid)

- **Status:** no-change (measured only)
- **Device / profile:** cloud, headless Chromium, phone page at DPR 0.5, GL draws skipped, readable builds, both sides of a pair together. Some of my own tests ran on the machine during these pairs; they hit both sides alike, but they widen the spread.
- **#4414 at `b8d87c536`** against `3b3609b2c` (green in the same place), 4 pairs: p50 18.7 17.5 16.7 19.5 -> 18.5 16.1 16.4 19.7; p95 35.1 26.4 29.5 35.7 -> 31.8 25.5 25.0 34.3; draws 141 both; 0 links in play; 74 -> 75 behind the card. Posted on the PR.
- **#4379**, `b9f20445b` against `1a20c219c`, 3 pairs with 16 Scouts and three salvos: p50 19.7 21.4 19.4 -> 19.2 22.1 19.5; p95 36.1 35.5 30.5 -> 36.3 38.2 30.9; most draws in a frame 144-148 -> 144-149; the one link in play is E62's, in both.
- **Not covered:** a real graphics card; several black Battloids at once.

### E64 — David's PC in Macross City, sessions of 2026-12-31

- **Status:** closed for the freezes, not reproduced for the slow frames
- **The freezes going into the city (3.1, 2.5, 2.0, 0.8 s)** all carry the run clock the join stopped at (36.3 and 28.4 s), and one session has a 582-frame stretch at that clock. That is the loading card. The Earth sessions' first-seconds freezes are at clock 0 up to 12 s in: the same. `timingsRecorder` left out only pause and title. Fixed in #4417 (covered frames are not play). My comment on #3864 was wrong and is corrected there.
- **The slow frames (p50 17-23 ms, CPU p95 20-36 ms)** are real readings on a PC with two builds running. The same PC on its quiet night (`nightly/pc.jsonl`, 2026-12-31): still city views 4.4 to 5.0 ms, p95 9.0 to 9.5. No flight is in that set.
- **Cloud desktop flight, one profiled load each, two at once:** roofs p50 27.2, p95 55.9; street p50 32.7, p95 62.4. No single function stands out; the two longest frames of the flight hold 44 and 17 ms of garbage collection. Trend only.
- **Next action:** read the city stretches of David's next sessions once #4417 is live. Reopen only if they are slow with the PC quiet.

### E65 — The window dolls' view is made in play on a plain city start (lead from E64)

- **Status:** open, cause found, nothing changed
- **Cause:** `windowGlint.wire.ts` makes `windowGlintView`, and `createPickupView` in it, in the first frame that asks, about 1.5 s after the card (`windowGlints=8`; frame 87 from the street, 94 over the roofs). One shader links, in a frame of 63 and 83 ms (cloud desktop, profiled). A join already asks for it behind the card (`ask()`, #3221).
- **Next action:** have a plain city start ask behind its card too; four pairs, links in play must go `1 -> 0`.

### E66 — The first time off the Cyclone freezes two frames (#4469)

- **Status:** open until merged · **Commit:** `d48c6e376` · **PR:** #4471
- **Device / profile:** cloud, headless Chromium, phone page at DPR 0.5, GL draws skipped, readable build
- **Scenario:** `harness/oneE66.sh <name> "&wave=12"`: Earth seed 5, `at=chase&death=off`, 43 s for the wave to land, ride into town until thrown off the bike (frame 1694 or 1695), firing.
- **Prior attempts:** never tried here. Same family as E56, E62 (coloured casters), E40, E19.
- **Lead:** David's phone captures (#4026): 44.6 (`drive`) then 105 ms; 69.8 (`drive noticed`), 46.1, 39.4 ms.
- **Cause:** `holdBlaster` makes the gun's mesh and material when first held; `City shadow pilot` is first asked for with `VERTEXCOLOR` and `NUM_BONE_INFLUENCERS 4`.
- **Rejection criterion (on #4469 first):** a shader built in play in any changed load, the two frames no shorter in any pair, or a changed picture.
- **Before / after, 4 pairs, no profiler:** links 2 2 2 2 -> 0 0 0 0; first frame 116 73 77 90 -> 47 49 44 42; second 43 63 62 67 -> 55 61 53 59; both 159 136 139 157 -> 102 110 97 101; p50 8.0 8.2 8.5 8.4 -> 8.0 8.2 8.4 8.4; p95 13.1 13.9 14.2 14.3 -> 13.4 13.5 14.1 14.3.
- **Visual evidence:** `shotpilot=-447:0:0:90`, no loading card, `FROZEN=1`, frames 60, 110, 140: 0 pixels differ. Do not compare pictures of loads that go through the card: it takes 8 or 15 frames, and play drifts apart.
- **Left over:** the first frame still uploads 1.6 MB, not looked into. The second is mostly E67.
- **Rollback:** revert the PR.

### E67 — One broken prop, every Invid's map (#4470)

- **Status:** open, cause found, for a builder
- **Scenario:** `harness/groundBench.ts <seed>` in Node: 60 props broken one by one, each kind's map asked for after each.
- **Numbers, warm median (longest), ms, seeds 5 and 11:** all 15.0 (29.4), 15.7 (32.5); Scout ground 2.9, 2.7; Scout sky 1.3, 1.4; Soldier 4.2, 4.1; Trooper sky 4.7, 4.3; Royal sky 1.1, 1.1. The first break, code cold: 54 and 62.
- **In play:** 30 to 37 ms of the step after the throw (profiled, `harness/who.cjs <r.json> <frame> openGround`).
- **Differs from E37:** that closed it at about 1 ms with Scouts only, before the other kinds had maps of their own.

### E68 — The new endless waves (#4445)

- **Status:** no-change (measured only) · **Commit:** `d48c6e376`, `earthendless=old` against today's
- **Numbers, 700 frames riding in and fighting, tests running on the machine at the time:** old 11: p50 12.6 11.3, p95 22.1 21.9, draws 125, 392k triangles. Wave 16: p50 9.4 9.3, p95 19.6 19.3, draws 103, 309k. Wave 9 (one load): 10.8, 20.6, 106. Wave 14 (one load): 11.0, 20.3, 122.
- **#3414 closed on it:** David's landscape capture of the old wave 11 with the bigger Invid missed 14 of 6,221 frames, CPU p95 11.7 ms. His portrait one was the Scouts-only link (`bigger=off`).
- **Not covered:** a real phone on the new waves; the hive (#4427) was not timed.

### Nights on David's PC, 2026-12-31 to 2027-01-01 (set 1 to 2, so a guide only)

- City stills 4.4-5.0 -> 3.0-3.4 ms; space work 4.0 -> 2.4; barrage p95 15.9 -> 15.6 (over 13.33), its longest 32 -> 16; Scouts p95 11.8 -> 12.6 (ranges overlap); fall p95 9.7 -> 11.8 (ranges overlap); Soldier 9.3 -> 9.2.

### E66 and E67, update — kept

- E66: PR #4471 merged 2027-01-01 15:21Z. E67: PR #4474 merged 16:37Z (`695b77eb8`).
- **E67, its parent against it, 3 pairs in turn, seed 5, all kinds, ms:** warm median 15.1 17.1 17.1 -> 1.8 1.7 1.8; second break 25.6 33.2 21.3 -> 4.3 4.2 3.8; first break 74.1 76.3 64.7 -> 85.8 75.3 69.8 (means 72 -> 77). The first one in the bench also pays for building the maps and for cold code.

### E69 — A fight in the hive's chamber (#4367, Tower's request)

- **Status:** no-change (measured only) · **Commit:** `bd26b7f20`
- **Device / profile:** cloud, headless Chromium, phone page at DPR 0.5, GL draws skipped, readable build, no profiler, two loads at once (one of each side)
- **Prior attempts:** never tried.
- **Chamber:** `&wave=2&alphahives=on&shotpilot=-112:0:-293.3:255`, `PLAN="look:60,land:1100:+KeyZ,fight:350:+KeyD,fight:350:-KeyD:+KeyA"`, read from frame 1181. 12 Invid up, 8 of them guards on the alert, 6 within 80 m. Wave 7 or later reaches the cap of 16 by itself, so no guard is called.
- **Street:** `&wave=2&alphahives=on&shotdrive=whole&saddlegun=off&shotbunch=8`, armour on and salvos, read from the card opening.
- **Chamber, 3 loads:** p50 8.5 7.7 7.4, p95 12.5 11.2 10.6, p99 17.7 15.4 14.5, draws 69 70 71, triangles 340-353k, longest 30 39 29, 0 links.
- **Street, 3 loads:** p50 12.3 10.0 10.3, p95 19.5 18.2 17.2, p99 24.5 26.0 24.3, draws 124-125, triangles 334-350k, longest 32 40 34, 0 links.
- **Pixels, really drawn in software (`interleave.ts`, `biome=earth`, portrait Pixel 7), held pose, 6 rounds:** street 409 ms (365-425), chamber toward the way out 289 (286-300), toward the wall 285 (280-303).
- **My mistakes:** KeyQ does not fire on foot, KeyZ does, so the first two sets had nobody fighting (thrown out). Use `harness/fight.cjs` to see who is alert before reading a fight, and `harness/open.cjs` to leave out the card's frames.
- **Weakness:** the two fights are not the same fight (on foot with the blaster, against armour and salvos).
- **Next action:** a real phone in the hive, from `npm run timings`; then the last box of #4367.

### E70 — Flying the Alpha (#4488)

- **Status:** no-change (measured only) · **Commit:** `bd26b7f20`; same profile as E69, wave 7
- **Over the town (`shothangar=over`), 3 loads:** p50 5.9 5.5 5.2, p95 11.0 10.4 9.4, draws 67-71, longest in flight 20-30 ms; one 55 ms frame in one load, not explained.
- **Boarded and lifted (`shothangar=ready`, KeyF after the card opens), 2 loads:** p50 4.8 4.9, p95 7.6 7.9, draws 89-91; the boarding frames 31 and 29 ms (one uploads 4.5 MB); 0 links.
- **A false alarm:** in one load started in the air, losing the jet took 134 + 72 ms and built 2 shaders, one of them the pilot's. Started in the air, the pilot had never been drawn. Boarded the normal way and flown into the town (2 loads, death on and off): one 41 ms frame, 0 links. Nothing filed.
- **Not covered:** the graphics card, a real phone, the Alpha's other forms (#4486).

### E71 — E65 closed: the dolls' view with the loading card on

- **Status:** closed, nothing changed · **Commit:** `bd26b7f20`; phone page, city 5, `at=chase`, card on, 2 loads
- The view is made at frame 1, behind the black. One shadow-depth shader (`COVER`, `THIN_INSTANCES`) links at frames 73 and 75 in a 29 and 36 ms frame; the card fades from 35 to 131. After it opens: 0 links, longest frame 22 and 25 ms. E65's readings did not wait for the card.
- **Trend:** reviewed to `313833060`. Draws flat at 189. Three p95 flags (`46f8c325e`, `4c6ad50b4`, `313833060`) on slow runners, an unflagged run between the first two.

### E72 — David's phone slows after a minute on Earth (session 369429b7086e)

- **Status:** closed for a build-up in the game, not reproduced; heat likely, not proven · **Commit:** `7c2981c` (his build) and `4892cfd34`
- **Device / profile:** cloud, headless Chromium, phone page at DPR 0.5, GL draws skipped, readable build, no profiler, both builds at once
- **Prior attempts:** E8 (600 s city soak). Never tried on Earth.
- **Lead:** CPU p95 11.4 ms in the first 10 s, 18.7 at 69-79 s with nothing within 150 m, 26.2 at 119-129 s. At 69-79 s step and render are both up about 1.6 times (6.8 to 10.9, 5.2 to 8.1).
- **Hypothesis:** something builds up over a run (brass, wrecks, debris, heap), so a long fight gets dearer on a machine of steady speed.
- **Rejection criterion:** the last windows' p50 no higher than those from 20 s on.
- **Empty ride, 133 s, seed 382460, his link's words:** old p50 6.5 at 20 s, 7.0 at 133 s; new 7.9, 9.1. The bike sat against something until about 75 s; the step of about 1 ms comes as it moves off and the view changes, then level. Nobody fought.
- **Fight, `shotdrive=whole&shotbunch=16`, wave 15, 133 s, back and forth, firing and salvos:** old p50 8.9 at 20 s, 8.7 at 133 s, p95 13.5, 11.8; new 9.1, 8.9, p95 13.5, 11.5. Heap's low point returns to 187-208 MB. 0 links.
- **Weakness:** one load a side; his fight had Royal Command and Shock Troopers near, mine 16 Scouts first; the real GL driver is not in it.
- **Outcome:** no build-up found. #4561 asks for the chip's own speed in each stretch, which would settle heat.
- **Next action:** read the next phone sessions over 2 minutes: does CPU climb again with few Invid near? If heat, the answer is less CPU work (the barrage, driveView).
- **Harness:** `harness/longRun.sh`, `harness/win.cjs`; `streetRun.ts` now takes `SEED`. Unminified builds need `BOOT_CHUNK_UPDATE=1`, in a scratch worktree, since it rewrites `tools/budget/boot-chunk.json`.

### E73 — Bush leaves and house trim (#4533, on for everyone)

- **Status:** no-change (measured only) · **Commit:** `06013ba2d` against its first parent; same profile as E72
- **Scenario:** `SEED=5`, `wave=2&shotdrive=whole&shotbunch=8&saddlegun=off`, `PLAN="ride:450:+KeyW,turn:250:+KeyA,on:300:-KeyA"`, from the card opening, 3 pairs.
- **Before / after:** p50 10.3 9.5 10.4 -> 10.4 9.9 10.4; p95 17.4 16.6 17.1 -> 17.8 16.1 17.3; draws 131 131 130 -> 134 134 133; triangles 379 381 379k -> 383 385 384k; 0 links.
- **Not covered:** the yards up close, the graphics card, a real phone.

### E74 — The hive's earth and stalks (#4552, off by default)

- **Status:** no-change (measured only) · **Commit:** `29b188db1` against `06013ba2d`; merged while being timed
- **Scenario:** `harness/interleaveEarth.ts`, 412x839, really drawn in software, 4 frames a round.
- **Hive ground close (`shotcam=-50:3:-250,0,215,-14`):** median 179 (147-194) -> 203 (195-229), 6 rounds; sides swapped 181 (175-195) -> 200 (195-234, one 394), 8 rounds. About 11-13% dearer, 1 draw fewer, about 7.6k more triangles; shader and triangles not split.
- **Main street:** 220 (210-238) -> 217 (169-251), level.
- **Next action:** a real phone near the crater. Numbers are on the PR.

### Trend reviewed to `c4428522a`

- Draws flat at 189. Two p95 flags: `9f7681f6a` (changes no game code, so the runner) and `c4428522a` on a runner as slow.

### E75 — The missile circus furnishes houses (#4559, #4661)

- **Status:** kept · **Commit:** `cc50f35b1` against `814dfae13`; fix against `8fc26798d` · **PR:** #4663 · **Ticket:** #4661
- **Device / profile:** cloud, headless Chromium, phone page at DPR 0.5, GL draws skipped, readable builds, no profiler, both sides of a pair together
- **Prior attempts:** E45, E46 (houses planned ahead). Never tried for look-aheads, which #4559 brought.
- **Scenario:** `harness/circus.sh <build> earth8 <rep>`: `shotbunch=8:3`, the top truck level's eight missiles, twice; first press about 2 s after the card opens. `early` stops after one. `rush` is a fast ride in, then two salvos.
- **Cause:** `widest`, `lands` and `clears` ask `way`, which goes in at open doorways (`FootWorld.near` -> `furnitureOf`). A held house not planned yet is planned whole in that step.
- **Tagged builds** (`planTag.world.ts` over `core/onfoot/world.ts`, read with `plans.cjs`), ms planned in a step, towns 5, 7, 11: before #4559 0 0 0; after 36 0 74 (29 and 74 in one frame). `rush`, three towns: 0 on both.
- **#4559 ordinary cost, one pair:** p50 12.2 -> 12.6, p95 20.7 -> 20.9. The city fighter's salvo was only run profiled and oversubscribed: `widest` 3.9 ms at worst.
- **Rule, set in #4661 first:** reject if a look ahead still plans a house in the 80 Node salvos, if they hit less, or if p50 or p95 is worse beyond the spread.
- **Before / after the fix, 8 pairs (4 planned, 4 added with sides started in the other order because p95 read higher in the first 4):** planning 55.7 41.6 39.7 57.2 55.7 57.3 42.8 0 -> 0 in all; longest frame of the salvo's 90, 69.6 52.7 51.4 67.5 74.5 85.0 67.2 32.6 -> 40.0 53.8 36.5 24.6 34.0 41.2 35.6 29.4; middle p50 13.6 -> 13.8, p95 21.5 -> 21.4.
- **Node, 80 salvos, four towns (`salvos.test.ts`):** look-aheads planning 19 -> 0 (0 before #4559), hits 305 -> 305.
- **Second cause, older, filed as #4662:** `pickupStep.ts` `floorAt` plans the house beside a drop, 46 times in the same 80 (40 before #4559).
- **My mistakes:** the first set pressed X behind the loading card, so no missile flew (thrown out); four loads at once oversubscribe this machine.
- **Visual evidence:** none needed, no picture changes.
- **Not covered:** real phone, graphics card, the Alpha in a browser.
- **Rollback:** revert the PR.
- **Next action:** confirm the merge; then the barrage.

### Night on David's PC, 2027-01-02 (`32d705376`)

- Barrage work p95 15.6 -> 15.1 (15-16.8), still over 13.33; its longest frame 16 -> 26.2 (16.3-28.3), a lead. Fall's longest 10 (9.6-19.5) -> 14.6 (12.6-16.9): the tool says slower, but the ranges overlap, so a lead. Soldier p95 9.2 -> 10.9 (ranges do not overlap), a lead. Scouts and space not comparable: the fight went differently. City and Earth stills 1.9-3.3 ms, level.

### Trend reviewed to `54c34b5e9`

- Draws flat at 189. Two p95 flags, `3d436f46e` and `54c34b5e9`, at p50 4.1 and 3.6 s: unflagged runs the same day read as slow (`e5fc574ec` 4.3 s), so the runner.

### E75 update — review passed, 2027-01-02

- PR #4663: `ci` and `visual` green, independent review passed with no blockers (its own 24 salvos: 35 hits of 96 on both sides). Merge not yet confirmed.
- **Left over, no ticket:** a missile's real flight that goes in at an opening can still plan that house in its step. Older than #4559. Measure how often before filing.
- Merged 2027-01-02 12:45Z.
