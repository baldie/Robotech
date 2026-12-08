# Cut list

Everything deliberately cut, deferred, or shipped disabled — with the reason.

Two jobs. It is the **post-launch content backlog**, and it is the **evidence of
scope discipline**: without it, cutting well looks identical to never having had
the idea. On the previous project the cut list existed only in David's head,
which made months of good scope decisions invisible in the retrospective.

**Agents: append here whenever you cut something, defer it, or ship it
disabled.** Do not ask first — recording a cut is not the same as making one,
and an unrecorded cut is the thing we are trying to prevent. Add a line, keep it
short, and say *why* rather than *what*. **Add the row to the bottom of the
table, not the bottom of the file** — the status key lives below it, and rows
appended past that heading stop rendering as a table.

| Date | Cut | Why | Revisit? |
|---|---|---|---|
| 2026-12-04 | Native desktop and mobile builds | The browser is the point — a friend clicks a link and plays. Native builds reintroduce installs and store review, the category that consumed ~25% of PocketSquire. | No |
| 2026-12-04 | Destructible environments / voxels | Only matters for city combat, which the slice does not contain. David also doubts voxels suit the cartoon look. | If it earns it |
| 2026-12-04 | KTX2/Basis texture compression in the asset pipeline | Every encoder path needs an external binary (`toktx`, `basis_universal`) or a browser-only WASM package, and the pipeline's no-external-binaries rule exists so it runs on a fresh clone and in CI. WebP already took textures from the dominant cost to a minor one (the remaining 69 MB is geometry), and KTX2's real win is GPU memory, which the 10 MB file budget does not measure. A future attempt should start from `ktx2-encoder`. | If it earns it |
| 2026-12-05 | Per-part collapse detection in the asset pipeline's sanity checks | `joinByMaterial` destroys primitive identity, so the occupancy grid is what is left to detect a part folding flat — and measurement says it catches region-scale loss only, roughly one lost part in six. The hero's 201 parts interpenetrate, so a neighbouring panel keeps covering the cells a lost one vacated; a finer grid raises the noise floor faster than the signal (legitimate simplification error reaches 20% per part by resolution 32). The `region-occupancy` check and its stated blindness stay, with a test that asserts the blindness so nobody reads green as assurance. A future attempt should use a one-sided distance check with its tolerance tied to the simplifier's error bound (~1% of length — tunable, unlike bin geometry), or tag primitives through `joinByMaterial` for exact detection. Mitigation meanwhile: the Task 7 comparison page puts a human eye on the hero, which beats any of these at spotting a missing panel. | If it earns it |
| 2026-12-05 | Image *decoding* in the Babylon load check | `checkLoadsInBabylon` proves that every image the glTF references is present and readable — a missing one is a `fail` — and stops there. Measured on a webp-textured fixture: missing fails, while bytes replaced with `'these bytes are not a webp image'` and bytes truncated to half length both pass, because a `NullEngine` has no image decoder to hand them to. Rather than fake a GL context, a future attempt should decode the written images directly with `sharp`, which the pipeline already depends on — that needs no Babylon at all. All three results are asserted by tests (`sanity.test.ts`), so the day this stops being true the tests say so. The truncation case was added in the pre-merge review, which found this sentence claiming three measurements while holding two. | If it earns it |
| 2026-12-06 | The asset comparison page (`public/compare/`, `compare.html`, its builder, viewer and `card-image.ts`) | Built to answer one question — which rung each model ships at — and every rung is now picked (#42, #46, #47; `Decisions/0008`). Left in the tree it would deploy ~31 MB of candidates nobody looks at and become permanent by default. Future decision cards use `game-card.ts`, which shoots the real game. If a model ever needs rungs compared again, restore `tools/assets/compare/` and `src/compare/` from git history (before #13) rather than rebuilding them. | If it earns it |
| 2026-12-06 | CPU skinning fallback for skinned models on WebGL1 devices without vertex texture fetch (#6, PR #103) | Built, reviewed and then cut. The game loads no skinned model: every `slice` variant bakes its pose, and the hero rig's 90-joint skin moves only a 24-vertex leftover cube. The fallback protected a model nobody loads, on devices that would struggle with this scene anyway, and it had only been run headless with spoofed caps. What stays is a tripwire: `committed-output.test.ts` fails if anything in `src/render/gameAssets.ts` is skinned, and fails if `scene.ts` or `mission.ts` name an asset themselves. Restore it from PR #103's first commit when a skinned airframe ships. | When a skinned model ships |
| 2026-12-06 | Hull markings (emblems, hull number, lettering) on the SDF-1 (#144) | No source found says which markings the ship carries or where (`Canon.md`, "The SDF-1's paint and markings"), and inventing them is the drift constitution §5 warns about. The #144 detail is seams, plate tone and paint edges only. Decals are the cheap route if a reference turns up. | Later |
| 2026-12-06 | Restoring the source model's baked normal maps (1003, 1004, 1009, 1011, 1013) in the SDF-1 slice (#144) | The slice keeps only base colour (`tools/assets/config.ts` `keepMaps`). The source has baked panel normals on five materials, which would add real detail, but restoring them means a pipeline change and five more 1,024 px textures (about 28 MB of GPU memory with mips, uncompressed) against the procedural seams' zero. Try it if the seams read as too regular after David's verdict. | If it earns it |
| 2026-12-06 | The Earth normal map, and Earthshine on the ship (#153) | The normal map is not committed (521 KB in every clone of a public repo for nothing shipped); it came with the set, from https://www.solarsystemscope.com/textures/download/2k_earth_normal_map.tif, and David keeps his copy. It is not used: at orbital distance relief is under a pixel, and the clouds carry the surface detail. It would cost a fourth texture (11 MB of GPU memory at 2K). Earthshine, Earth's blue light reflected onto the hull's dark side, would need a second light or an environment change; the hull's lighting baseline is Decisions/0013 and this task is the backdrop. | If it earns it |
| 2026-12-07 | The autopilot handoff into the breach: control taken away near the hole, the fighter flown in, the doors closing behind it (#195, now #200) | #195 shipped the wound's look only. The handoff takes control away (core movement, a foundation per constitution �2), moves beat 7's ending (the run ends the step the player crosses the portal, so there is no time to watch doors close), and hands gravity to an interior that does not exist yet. Planned behind a switch in #200. | Later |
| 2026-12-08 | Macross City in the run (#216): the city shell ships behind `?biome=city` only, with no arrival, no gravity and no collision against props (since #244 it downloads neither the SDF-1 nor the intruder) | The arrival is #215's and gravity with it; the shell is the tracer bullet that work stands on. Props (lamps, cars, trees) are too small to graze at fighter speed and are #224's breakables. | Later |
| 2026-12-08 | Guardian mode's extras (#218): leg-thruster plumes while it hovers or skates, stomping that breaks things, feet that stay planted through a stride, and Guardian outside the city | It ships behind `?guardian=on`, city only, waiting on David's card. The burner simply goes out while the legs are down and lights as they fold. There is nothing breakable yet (#224). The walk swings each leg about its hip over a still clip, so the soles slide a little. Space has no ground to stand on. | Later |

## Back in scope

Cuts David has since put back in scope, kept so the line's history stays readable.

| Cut on | Cut | Why it was cut | Back in scope |
|---|---|---|---|
| 2026-12-04 | Weapons, missiles, attacks and damage | Out of the thin slice by David's explicit call. The slice exists to prove look, feel and control response; combat would add scope without testing any of that. This covers the player's own weapons; the backdrop battle's missile salvos (#197) are scenery the player cannot fire or be hit by. | 2026-12-08, by David ([#256](https://github.com/baldie/Robotech/issues/256)) |
| 2026-12-04 | Battloid and Guardian transformation | Wanted ("eventually"), but the slice only needs fighter mode to answer the feel question. | 2026-12-08, by David ([#256](https://github.com/baldie/Robotech/issues/256)) |
| 2026-12-04 | A real interior beyond the hull breach | Beat 7 becomes a trigger plane and a cut to black. Keeps the only modelling task off the slice's critical path. Costs the beat its arrival; revisit if the ending reads as abrupt in play. | 2026-12-08, by David, with on-foot travel ([#256](https://github.com/baldie/Robotech/issues/256)) |

## Status key

- **No** — settled, do not reopen without a `decision` issue.
- **Later** — wanted, out of appetite for now. Genuine backlog.
- **If it earns it** — would need evidence from play, not from planning.
