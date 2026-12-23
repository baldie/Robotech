# Ledger

Last updated 2026-12-08. Keep it short; GitHub is the source of truth for state.

## David's standing calls (2026-12-08, #256)
- **Scope moved:** the new biome, transformation, on-foot travel and weapons are all in scope (`CONSTITUTION.md` §4, `CutList.md` "Back in scope"). Since 2026-12-23 there is no finish line (#2793).
- **Ship-and-log** in `colour-lighting`, `silhouettes` and `pacing`: ship the best guess, log it in `Taste.md`, no card unless `blocking`. Cards still go to him for `materials`, `ui`, `audio`. Since 2026-12-23 those three start at the toggle stage, and areas are earned (constitution §2, #2793).
- **Features ship behind Options toggles**, not URL switches (#255).
- **He plays every merge; silence means aligned.**
- **Chrome is allowed** for browser work.
- **Auto-merge** is the durable merge policy (#106).
- Taste and rules: `Taste.md`, `CLAUDE.md`.

## System sequence
Guardian (#218) -> Battloid (#219) -> main gun (#220) -> missiles (#221) -> on foot (#222, #223).
Beside it: damage model (#227), city destruction look and sound (#224, #225), enemy AI (#192-#194), entering buildings (#191), guidance without words (#226).

## In flight
| Work | Issue | PR |
|---|---|---|
| Guardian mode behind a toggle | #218 | #252 |
| Building interiors, the skeleton | #217 | #250 |
| SDF-1 interior arrival | #215 | #253 |
| Options toggles replace URL switches | #255 | #272 |
| Merge gate and auto-merge | #106 | #260 |
| This ledger, Lark, the `idea` label | #261 | this PR |

Open bugs: #273 (verdict #187 not applied), #274 (verdict #105 not applied), #275 (intruder colour vs Canon).

## Waiting on David
- #235 Damage and health model (`blocking`)
- #251 Guardian mode's feel, controls and transform (`blocking`)

## Retro outcomes (first retro, 2026-12-08)
- His verdicts matched the recommendation 19 of 19 in colour-lighting, silhouettes and pacing; he overrode 7 of 12 in materials, ui and audio. So: fewer cards, in the first three only.
- Scope widened; weapons, transformation and the interior left the cut list.
- Agents are to make the creative direction durable (Lark), give it a feedback loop (`ideas.md`), and prototype its top ideas behind toggles.

## New assets: the Low Poly Everything Bundle (2026-12-12)

David bought EH98's **Low Poly Everything Bundle** on itch.io (https://eh98.itch.io) and asked that Lark go through what it now makes possible. **Lark: read this, and spec section B, and propose ideas the bundle unlocks.**

- **Where:** only on David's PC, at `assets/private/eh98/` (git-ignored). The licence forbids redistributing source files, so they never enter git. Only baked kits ship, so a build that uses them is machine-only (a local builder, not a cloud one).
- **Full inventory with triangle counts, sizes and how each piece maps to our city:** `docs/superpowers/specs/2026-12-12-city-upgrade-audit.md`, section B (B1 packs, B2 mapping, B3 missing, B4 excluded and why). The plan for the city is section C, issues #1043–#1046, with card #1041 open.
- **Packs on disk now:** Low Poly City Mega Kit (151 models), Low Poly Japanese Street (47), River City (100), a VFX kit for Godot (33 effects, shaders only, reference), and the Mega Kit and Japanese Street generator add-ons. The bundle has more packs that David hasn't downloaded yet (see the itch page). The River City generator add-on isn't downloaded either.
- **By kind:**
  - **Vehicles:** six River City cars with separate swinging doors, hub-pivoted wheels and seated interiors (hatch, EV, classic, sedan, taxi, van). Also Mega Kit bus, ambulance and police SUV; forklift. Flying cars and supercars are excluded as off canon; kei cars by David's word.
  - **Buildings:** 8 Japanese shops (ramen, cafe, bakery, greengrocer, flowers, books, barber, laundromat), machiya, a konbini, apartments, 19 Mega Kit exteriors, 4 Mega towers, 16 River City skyscrapers (97–275 m), old town houses, a town hall, and 10 venues with interiors (including a tower lobby).
  - **Interiors:** 28 Mega Kit pieces (walls, doors, windows, floors, living room, kitchen, bedroom), much lighter than today's office pack.
  - **Props:** lamps, traffic lights, benches, bins, bus stops, vending machines, phone booth, mailbox, bicycles, scooters, AC units, utility poles, paper and stone lanterns, bamboo fence, road signs, crates, pallets, barrels, shipping containers, floodlight masts, guard booths, bandstand, rotunda, statue, playgrounds, gazebo.
  - **Trees:** sakura, maple, niwaki pine, bamboo, city and "future" trees.
  - **Effects:** the Godot VFX kit (33 effects) as reference for our own shaders.
  - **Characters:** six rigged pedestrians, excluded: the city is evacuated (Canon.md). No mechs in the bundle.
- **Standouts:** the cars' working doors and wheels (a drivable car, #810, needs no re-bake), the Japanese shop rows with real 3D Japanese lettering, the 275 m skyscrapers (the only buildings that fit our lots), the venues with full interiors, and the depot props (containers, forklift, floodlights) for UN Spacy depots.
- **Held back with reasons** (B4): shrine, torii and bathhouse (invented religious sites), heavy industry, water and bridges (the hold's floor is a deck), the gas station set.
