# 0004 — Hero assets for the thin slice

**Status:** decided · **Date:** 2026-12-04 · **Raised by:** Claude · **Decided by:** David

David chose asset strategy **B**: one real Veritech, crude SDF-1, because in
third person the Veritech fills the frame and is the thing that has to read as
Robotech. This records what is actually available.

## What I searched

Sketchfab's public API (`/v3/search?downloadable=true`) across twelve queries —
macross, robotech, veritech, valkyrie, sdf-1, zentraedi, queadluun, battloid,
regult — then the detail endpoint for each shortlisted model to confirm licence,
triangle count, texture count and download availability. Also checked itch.io
(flight-sim mods), TurboSquid, CGTrader, Cults3D and the Sketchfab Store.

**63 downloadable Macross/Robotech models exist on Sketchfab.** Nearly all are
CC Attribution. The paid and print-oriented sources are worse on every axis: STL
files have no UVs or materials, the Flight Simulator mods are in a proprietary
format with no stated licence, and the Sketchfab Store VF-1D is 254k triangles
and paid.

## Shortlist — all CC Attribution, all downloadable, commercial use allowed

| Role | Model | Tris | Textures | Link |
|---|---|---|---|---|
| **SDF-1** | SDF-1 Macross, by Hakuru15 | 10,458 | 84 | [page](https://sketchfab.com/3d-models/sdf-1-macross-356197246a82412dba845143d95685c8) |
| **Veritech A** | Macross Veritech Fighter Second Form, by Crusty Bread | 19,675 | 1 | [page](https://sketchfab.com/3d-models/macross-veritech-fighter-second-form-1adb9a226b404ee49f4aded7a7034dd9) |
| **Veritech B** | Macross Veritech Fighter WIP, by Crusty Bread | 20,299 | 1 | [page](https://sketchfab.com/3d-models/macross-veritech-fighter-wip-e834f52d8476439f87aa7f6d63038a1f) |
| Cockpit | Macross Veritech Cockpit, by Crusty Bread | 23,620 | 0 | [page](https://sketchfab.com/3d-models/macross-veritech-cockpit-8bf4e8eaabd9403bbca73ebfa529fee9) |
| **Queadluun-Rau** | Meltrand Queadluun-Rau Power Armor, by buritai | 473,542 | 4 | [page](https://sketchfab.com/3d-models/meltrand-queadluun-rau-power-armor-36d551e360524dfa948a681c338673cf) |
| Queadluun-Rau (SD) | SD Macross Queadluun-Rau Miriya, by tipatat | 17,366 | 0 | [page](https://sketchfab.com/3d-models/sd-macross-queadluun-rau-miriya-c45e5442673140cc828e38f1fed5ba2b) |

Later, if wanted: Robotech Battle Pod / Regult (405k, ArteEn3D), Zentradi
Shuttle (290k, buritai), VF-1S Battroid (12.6k, EggMan28), Veritech VF-1J 2020
(112k, VHM777). All CC Attribution.

## Recommendation

**SDF-1 by Hakuru15, Veritech by Crusty Bread, Queadluun-Rau by buritai.**

- The SDF-1 is the single best find: 10k triangles with 84 textures is exactly
  right for a structure that is enormous but mostly seen at distance.

> **Correction, 2026-12-04, from the builder check.** "Mostly seen at distance"
> is wrong, and the thin-slice staging contradicts it in three of seven beats:
> the player launches from its deck, chases along its hull, and flies into it.
> 5,323 vertices across roughly 1,210 m is about one vertex every 20 m of hull,
> and the author's own description says it is "just a quick low poly macross
> ... not really a lot of details." The model is still the right pick; the
> reasoning for it was not. How the hull reads up close is an open question in
> the thin-slice design.
- Crusty Bread's three models are one coherent set by one author, published
  2025. Visual consistency between the hero mecha and its cockpit matters more
  than either model does alone.
- The Queadluun-Rau at 473k needs decimating to roughly 30-50k before it goes
  in a browser. Mechanical work, not judgment.

**Against the SD set.** `tipatat` has a large, coherent, genuinely charming
super-deformed Macross collection — including a 17k Queadluun-Rau that would
need no decimation. It is the cheapest path and it is the wrong one: SD is
chibi-proportioned, and the brief is awe. Cute and awe are different feelings.

## Decided

David looked at both Crusty Bread Veritechs. **A is the armoured fighter, B is
the same airframe without armour. Neither is Guardian mode.** He chose **A**.

So the slice ships:

| Role | Model | Author |
|---|---|---|
| Hero mecha | Macross Veritech Fighter Second Form (armoured) | Crusty Bread |
| Setting | SDF-1 Macross | Hakuru15 |
| Intruder | Meltrand Queadluun-Rau Power Armor | buritai |

Two consequences worth recording.

**A and B are the same airframe armoured and unarmoured.** That is a free
visual progression nobody designed for: armour can attach or shed as a state
change rather than a model swap, which lines up with the brain dump's
"power-ups ... just on screen, you fly through the object." Not for the slice,
but do not throw B away.

**No Guardian model exists in this set.** Transformation is already cut from
the slice (`CutList.md`), but when it comes back, the asset is a gap rather
than a conversion — plan for sourcing or building it, not for reusing these.

## Superseded: what only David could decide


Which Veritech looks right is art direction, which `CONSTITUTION.md` §7 reserves
to him. In particular: "Second Form" and "WIP" are the same author's two
Veritechs, and from metadata alone I cannot tell which is Fighter mode and which
is Guardian. The slice needs Fighter. **Open both viewer links and look.**

## Conditions that come with this

- **CC Attribution requires crediting each author.** A `CREDITS.md` shipping
  with the game, and a credits line reachable from the UI. Not optional, and
  cheap if done now rather than retrofitted.
- **The licence covers the modeller's mesh, not the underlying design.** Harmony
  Gold, Big West and Studio Nue own the Veritech and SDF-1 designs. CC-BY from
  an uploader cannot grant rights they do not hold. This changes nothing about
  the project's existing non-commercial position — see `0003` — but nobody
  should mistake CC-BY here for clean IP rights.
- **Downloading needs a Sketchfab login.** The API download endpoint is
  authenticated, so an agent cannot fetch these. David downloads them; after
  that everything is automatable.
- **Non-commercial widens the pool.** CC-BY-NC models are usable here too, which
  several good Veritechs are. CC-BY-NC-**ND** ones are not: converting and
  decimating is a derivative work.

## Canon note

The premise — chasing an enemy mecha through a breach in the SDF-1's hull — is
**invented, and belongs**. It is not a specific episode. Miriya's infiltration
was on foot and micronized, not a Queadluun-Rau flying into a breach. But
Zentraedi forces breaching the SDF-1 during battle is canon (Macross Saga
episode 22, "Battle Hymn"). This is exactly the `CONSTITUTION.md` §5 case:
real units and setting, invented scenario.
