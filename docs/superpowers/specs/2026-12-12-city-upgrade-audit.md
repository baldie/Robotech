# Macross City upgrade audit: EH98 kits onto our generator

Date: 2026-12-12. Repo `c:\Users\David\Robotech` at `43ac288b` (main). City biome only (space is #1023).
Nothing in the repo or on GitHub was changed to write this. Every number is marked **measured** (I ran it or read it from a committed test) or **estimate**.

## 0. Read this first

**The short version.** Our city is not a set of building models. It is about 630 boxes whose windows, shopfronts and paving are painted by one shader, in 16 draw calls. That is why it is cheap, and why it looks boxy. The kits cannot replace it one for one: their buildings are 6 to 13 m wide whole meshes at a 3 m storey, and our lots are 17 to 150 m wide at a 4 m storey.

**My main call.** Keep the painted boxes as the wall, the far view and the truth for glass, interiors and collision. Add the kits on top as:

1. **Props and cars**: straight swaps through the kit pipeline we already have.
2. **Relief**: kit pieces (window surrounds, balconies, shopfronts, awnings, eaves, roofs, crowns, fins) thin-instanced onto each wall near the eye, cut at design time to our bay grid so they line up with the painted windows.
3. **Rooms**: kit partitions, doors, floors, ceilings and furniture on the floor the pilot stands on.

This keeps everything in answer 9 working because none of it moves. The alternative (kit walls replacing our walls) is in question E1.

**The three facts that shape the plan.**

| Fact | Source | What it forces |
|---|---|---|
| The desktop triangle line has 33 triangles of headroom by its own sum; the worst real frame is 421,172 of 450,000 | `src/core/city/fxBudget.ts:160-173`, `tools/assets/kit.test.ts:259-287` (measured) | Every slice must pay for itself. Props and traffic lights get lighter first, and that saving funds the facades |
| Storey 4 m, sidewalk 6 m, streets 26 to 64 m; kits are 3 m storeys and 8 to 12 m roads | `src/core/city/layout.ts:34-71` | Facade pieces bake at 4/3 scale; kit road tiles cannot be used; props and cars stay real size |
| One table says where glass is, read by the shader, the interiors, the breaking glass and enemy sight | `src/core/city/facade.ts:27-49`, `:240`, `:285` | Relief is cut to that table, never the other way round |

**River City arrived while I worked** (Tower's note). It is at `assets/private/eh98/RiverCity_Models_v1.1/RiverCity/` and I inspected it. The car section is from the real files.

---

## A. How the city is built today

### A1. Layout and seed

- `macrossCity(seed, options)` (`src/core/city/levels.ts:284`) is what the game calls. It wraps `cityLayout` (`src/core/city/layout.ts:877`) and adds terraces, ramps, overpasses and the tram.
- The seed is random per visit unless `?cityseed=` pins it (`src/render/city/biome.ts:311`).
- The hold is 2,400 by 1,400 m, ceiling 440 m, storey 4 m (`layout.ts:34-47`). Sidewalk 6 m, street 26 m, avenue 32 m, boulevard 52 m (`layout.ts:66-71`).
- Streets come from `streetLines` (`layout.ts:502`). The diagonal avenue, superblocks and square come from `cityShape` (`layout.ts:1241`). The hull edge comes from `core/city/hull.ts`. The highway is `layout.ts:1868`.
- Each lot becomes a `Building` of one to three `Part`s (`layout.ts:148`, `:222`, `building()` at `:598`). Seven archetypes: block, stepped, podium, round, wedge, chamfer, lobby. Seven facades: plain, ribbon, grid, fins, curtain, panel, banded (`layout.ts:144`).
- Heights come from `heightAt` (`layout.ts:549`).
- Colours are indexes into a 12-colour pastel `PALETTE` (`layout.ts:442`).

**Measured, seed 3** (my script over `macrossCity`):

| | |
|---|---|
| Buildings / parts | 632 / 883 |
| Heights | min 16 m, median 28 m, 75% under 40 m, max 172 m |
| Lot short side | 17 to 82 m, median 35 m |
| Lot long side | 26 to 150 m, median 49 m |
| Buildings 28 m or lower / 70 m or taller | 366 / 62 |
| Buildings with shops at street level | 453 |
| Layout props | 8,829 (2,391 lamps, 1,337 trees, 469 cars, 241 signals) |
| Signs / awnings / footbridges | 601 / 172 / 20 |
| Wall area | about 3.65 million m², or 228,000 cells of 4 by 4 m |

### A2. Building shells

- `buildCity` (`src/render/city/build.ts:200`) turns the layout into 12 merged tile meshes (`TILES_X` 4 by `TILES_Z` 3, `:103`), one hold mesh and one lane-paint mesh.
- `building()` (`build.ts:519`) emits a box, cylinder, chamfered box or wedge per part through `Geo` (`src/render/city/geometry.ts:184`). It adds cornices (`build.ts:658-733`), parapets and a helipad H.
- Each face carries its size in metres, a pattern id and a seed (`geometry.ts:47-84`). The shader draws everything else.
- `createCity` (`src/render/city/index.ts:328-408`) hands the arrays to Babylon. Tile index buffers are dynamic so buildings can be swapped for rubble.

### A3. Windows, glass and how glass breaks

- **Where glass is**: `GLAZING` in `src/core/city/facade.ts:27-49`, one row per facade (bay period and pane span, across and up). Shopfronts are `SHOP` (6 m bay, `:55`). Double-height lobbies are `:66-70`.
- **Four readers of that one table**:
  - the shader (`src/render/city/shader.ts:211-273`);
  - the interiors, which cut their windows from `windowRects` (`facade.ts:285`);
  - breaking glass (`src/core/city/glass.ts:3`);
  - enemy sight through windows (`src/core/city/windowSight.ts:26`).
- **Breaking** (#363): `Panes` and `Glass` (`glass.ts:190`, `:431`) pick panes near a hit. `glassView.ts` draws a quad 3 cm proud of each broken pane with a dark jagged hole. The crack web is `src/core/city/shards.ts` (#565). Shards fall and leave glitter (`glass.ts:544`, `:625`).
- Three draw calls at most, none until something breaks (`src/render/city/glassView.ts:14-18`). The city shader is not touched.
- A pane a door stands in never breaks (#732). Broken stays broken for the run.
- Worst cost: 9,584 triangles desktop, 5,256 low power (`glass.ts:111`, measured through `cityLine`).
- Taste verdict: dark jagged holes (#382); irregular shards (#565).

### A4. Roofs

- `roofDressing` (`src/core/city/roofs.ts:112`) gives each roof one of five recipes on its own seeded stream. Drawn by `prop()` (`build.ts:837`) into the tile mesh.
- Roof types: plant, garden, glass, pad, dome, bare (`layout.ts:220`).
- Slanted roofs are built honestly (#714). Stair headhouses and roof exits come from `src/core/city/stairFrame.ts`.
- Red warning lights: `src/render/city/beacons.ts`, one mesh.

### A5. Roads and sidewalks

- The street is the hold's floor plate. Asphalt is a 256 px texture made in code (`src/render/city/asphalt.ts`), sampled from world x/z. David's verdict: "asphalt, no squares" (#331).
- Lane paint, arrows and crossings are one mesh drawn with a depth offset: `lanes` (`build.ts:1264`), `wayLanes` (`:1387`), `deckLanes` (`:1481`). Seed 3: 12,514 triangles (measured).
- Sidewalks, lawns and the median are raised slabs from `groundSlabs` (`src/core/city/ground.ts:72`). The same list is what the pilot stands on (`footGround`, `:324`). Paving is shader pattern `P.paving`.
- Contact shading is a baked distance field (`src/render/city/contact.ts`).

### A6. Props and street dressing

- `dressCity` (`src/core/city/dressing.ts:224`) returns `Placement`s (`:35`): item, position, yaw, scale, optional stretch, tip, char.
- The shell leaves out what kits draw: `MODELLED_KINDS` and `shellLayout` (`dressing.ts:65-80`).
- `createCityProps` (`src/render/city/props.ts:53`) loads the kits after the city is up, in the background. If a kit fails, the street goes without.
- `InstanceSet` (`src/render/city/kitView.ts:415`) thin-instances each item: one draw call per item and texture. Only instances within reach of the eye are uploaded.
- Reach and stand-ins are in `src/core/city/budget.ts:17-57`. Low power is 0.6 of every reach (`:33`).
- A far stand-in dissolves in through a Bayer screen door (`src/render/city/propShader.ts:12-18`).
- Kits today (`src/core/city/kits.ts:5-29`): car1 to car4, suv, lights, street, vending, trees (old), grove (sealed Lux trees, #632), boxes, furniture, office and the pickups.
- Seed 3 places 6,390 instances of 33 items on a desktop, 4,089 of 28 on low power (measured).

### A7. Cars

- The layout scatters `car`, `sedan` and `van` props (`layout.ts:852`).
- `parkedCars` (`dressing.ts:411`) maps each to a kit item through `CARS` (`kits.ts:96-100`). It adds stopped cars, deck cars and tunnel cars, and keeps aprons, medians and tunnel mouths clear.
- The evacuation adds jam cars (`src/core/city/evacuation.ts`).
- Seed 3 has 533 cars at a mean of 3,443 triangles (measured; they range from 2,034 to 7,791, `kits.ts:304-311`).
- Full model to 130 m, a 36-triangle box hull to 300 m (`budget.ts:17-22`, `:40`).
- **Paint**: a seeded tint per car (#366, `src/core/city/carPaint.ts:169-237`). Body vertices are found by palette cell or vertex colour (`:22-45`).
- **Damage**: rounds dent a car at 3 damage and blow it at 12 (`src/core/city/carBlast.ts:16-45`). It then burns out to a **charred wreck that stays** (`kitView.ts:344-353`, `carFireView.ts`). Alarms and hazard lights are `src/core/city/hazards.ts`.
- A stomp squashes a car to about half height (#387 verdict B, `src/core/city/breakables.ts:63`).
- **Collision**: cars are boxes sized from `ITEM_SIZES` (`src/core/world/city.ts:190-195`). While breakables are on they are run through and slow you (`src/core/city/breakThrough.ts`).

### A8. Signs

- Shop signs and roof boards are `Sign`s (`layout.ts:303`) from `shopSigns` (`:1988`) and `roofSign` (`:2044`). Labels are English, invented, plus WHITE DRAGON (`layout.ts:458-490`).
- Boards are boxes in the tile mesh (`build.ts:1231`). Lettering is one canvas atlas and one mesh (`index.ts:496`, `:605`).
- Awnings: `build.ts:815`.
- Story signs:
  - Miss Macross billboard and posters: `src/core/city/billboard.ts`, `src/render/city/billboardView.ts` (#271).
  - RECORDS and RADIO shop signs: `src/core/cassette/shopSigns.ts:14`.
  - Their rooftop boards: `src/core/cassette/boards.ts:59-103`, `src/render/city/shopBoards.ts` (#690).
- All story signs are canvas textures made in code. There is no Japanese text anywhere today.

### A9. Interiors

- `interiorFor(layout, id)` (`src/core/city/interior.ts:1383`) builds one building on demand from its own seed. Plans: lobby, shops, open, corridor, offices, hall (`:90`).
- Sizes: slab 0.3 m, street door 2.4 by 2.7 m, inner door 1 by 2.2 m (`interior.ts:70-88`). Clear height 3.7 m.
- Windows are cut exactly where the facade paints them.
- **Drawing**: one merged mesh plus one glass mesh per building, two draw calls (`src/render/city/interior.ts:1-9`, `interiorView.ts`).
- **Streaming**: `src/core/city/stream.ts`. Buildings within 150 m (90 m low power) are built a slice per frame and drawn whole behind their windows (#629, `stream.ts:52-55`, `src/render/city/allInsides.ts`).
- **Furniture**: the LAYERLAB office pack (#317), 140 items, one floor at a time (`src/core/city/office.ts:775`, `src/render/city/officeView.ts`). Up to 63,000 triangles a floor (`office.ts:74`). The fallback is the `furniture` kit (`src/core/city/furnish.ts:146`).
- **Stairs**: open railed stairs (#533), wells (#409), roof exits (`stairFrame.ts`).
- **Lifts**: in buildings 28 m and up (`src/core/city/lifts.ts:112`, `:290`), a real ride (#634), buttons (`liftButtons.ts`), views `liftView.ts` and `liftCarView.ts`.
- **Doors**: every street door is a two-leaf shutter that opens within 5 m (`src/core/city/shutters.ts:40`, `:185`; `shutterView.ts`). The facade is cut open by a shader uniform (`shader.ts:356-358`). Far doors are `farDoors.ts` (#923).
- **Wrecked offices**: `src/core/city/wreck.ts:166`. Ceiling lights go out with damage (`ceilingLights.ts`).

### A10. Tram, stations, footbridges

- `Tram` (`levels.ts:96`), tuning `TRAM` (`:135`), stairs (`:183`), train position `trainAt` (`:807`).
- Drawn into the tiles and hold mesh by `tram`, `tramStair`, `carInside` and `train` (`build.ts:1919-2125`). The train moves by a shader uniform (`index.ts:383-386`).
- Footbridges: `layout.ts:2083` and `levels.ts:655`; drawn by `bridge` (`build.ts:1205`). Their doors are `src/core/city/bridgeDoor.ts` (#866).
- Terraces, ramps and overpasses: `build.ts:1750-1917`.

### A11. Destruction and collapse

- `Ruins` (`src/core/city/ruin.ts:542`): toughness by size (`:129`); stages standing, wounded, rumbling, fallen (`:1-22`).
- `ownersOf` (`:431`) says which roof props, signs, awnings and bridges fall with a building.
- The shell records each building's index ranges and bakes its rubble into the tile (`build.ts:215-228`, `:340-350`, `src/render/city/rubble.ts`). A fall rewrites the tile's indices in place (`indexEditor.ts`, `index.ts:525-603`). A sinking copy is `build.ts:310-325`.
- Smoke, dust and fire are one pool (`ruinView.ts`).
- Trees burn (`treeFire.ts`). Poles lean. Bullet holes and scorch are decals (`holeKit.ts`, `scorchKit.ts`, `wreckScorchKit.ts`).
- Cover: Battloid crouches behind solids (#689).

### A12. Collision, one world, contact, placement (#971)

- `cityWorld` (`src/core/world/city.ts:70`) builds one tagged box set: building parts, bridges, highway, gantries, levels and tram, cars, pilasters, hold dressing, end doors, tunnel, hold slabs, posts, raised ground. Layers are `src/core/world/layers.ts:9-54`.
- Every system reads a view of it: `solidBoxes` (`:134`), `footBoxes` (`:139`), `standBoxes` (`:144`), `groundBoxes` (`:149`).
- `core/world/golden.ts` pins each old list by fingerprint.
- Rays and blasts: `src/core/world/occlusion.ts` (`MASKS` at `:99`).
- Bodies meeting bodies and the world: `src/core/world/contact.ts` (`BODY_KINDS` `:123`, `CONTACT` `:389`). Both are exhaustive tables.
- Part boxes: `partBox` (`src/core/world/structure.ts:28`). Car and post boxes come from `ITEM_SIZES`, so **a kit swap changes collision only where an item's size changes**.
- Placement rules for pickups: `spread` (`src/core/city/placement.ts:64`).

### A13. Asset pipeline

- `npm run assets` runs `tools/assets/run.ts`. Kits are configured in `tools/assets/kits.ts` (`KitConfig` `:100-150`) and baked by `bakeKit` (`tools/assets/kit.ts:979`) into `public/assets/kits/<kit>/scene.glb`.
- Per item: nodes cut out, stood on y = 0 facing +z, scaled; **each material's colour goes into vertex colours**; emissive becomes "lit"; primitives joined; normals dropped; Draco compressed (`kit.ts:1-13`).
- Per-material overrides: `MaterialStyle` (`kits.ts:24-31`). Pastel lift and saturation per kit.
- Stand-ins: `maxTriangles` and `hull` (`kits.ts:55-67`).
- **Private kits** (#318): source in git-ignored `assets/private/`, only the bake committed. Without the source the pipeline keeps the committed output byte for byte (`kit.ts:14-19`, `planKit` `:1146`). `tools/assets/kit.test.ts` fails if a pack file is tracked.
- **Sealed kits** (#632): encrypted blob, opened in memory (`kits.ts:120-127`, `src/render/sealedModel.ts`).
- Design-time Blender steps exist already: `tools/assets/blender/grove.py`, run with `--disable-autoexec --factory-startup`.
- Sizes and triangle counts are mirrored in `src/core/city/kits.ts:107-480` and held to `kits.json` by tests.
- Known gap: a config change on a machine without the source goes stale silently (`assets/private.md`, last section).

### A14. Cel shader and palette

- City shader: `src/render/city/shader.ts` (`cityFragment` `:318`). Unlit, three light bands 0.7 to 0.93, ink on face edges, haze. Look: `CITY_LOOK` (`src/render/city/looks.ts:31`).
- Prop shader: `src/render/city/propShader.ts`. Same key light and haze. Brighter bands (`PROP_BANDS`, `kitView.ts:280`). Ink on creases from barycentrics (`src/render/city/ink.ts`), so every triangle owns three vertices.
- Per-instance attributes already exist: tint (cars), burnt (trees), hazard.
- Taste rules that bind this work:
  - pastel, inked (#242);
  - framed and capped facades (#432);
  - a bought model is redrawn into the cel look and keeps its silhouette (#632);
  - no ink on asphalt (#331);
  - damage is drawn, not simulated (#804).

### A15. LOD and low power

- `isLowPower()` (`src/main.ts:735`).
- Low power: reach times 0.6, every other lamp, small roof clutter skipped (`build.ts:361`), fewer shadow casters (`budget.ts:128`), fewer lobbies (`stream.ts:322`), shorter interior stream.
- Shell LOD is the shader itself: patterns box-filter to flat tones with distance (`shader.ts:363-375`).

### A16. Triangles and draw calls today

"99k triangles in 16 meshes for seed 3": **confirmed as the low-power figure.** The log line is `src/render/city/biome.ts:492`.

| Seed 3 (measured) | Desktop | Low power |
|---|---|---|
| Tiles | 103,956 | 83,416 |
| Hold | 3,172 | 2,948 |
| Lane paint | 12,514 | 12,514 |
| **Shell total** | **119,642** | **98,878** |
| Shell meshes | 16 | 16 |
| Kit props, worst street eye (100 m grid) | 231,734 | 103,924 |
| Kit props at the spawn (230 m up) | 65,330 | 22,142 |

Sixteen meshes is 12 tiles, hold, paint, window-wall glass and signs, asserted in `src/render/city/build.checks.ts:36`.

**The committed lines** (`fxBudget.ts:160`): 450,000 desktop, 300,000 low power.

| Worst frame (pinned in tests) | Desktop | Low power |
|---|---|---|
| Shell + kits | 403,339 (seed 29) | 249,961 (seed 11) |
| With evacuation signs (standard) | 421,172 | 253,908 |
| `cityLine` sum (old un-kitted shell + glass + lobbies + effects) | 449,967 | 242,817 |
| Headroom by that sum | **33** | 57,183 |

**What the worst desktop frame is made of** (seed 29, eye at -720, 140; measured):

| Kit | Instances | Triangles |
|---|---|---|
| Cars (five kits) | 95 | 106,291 |
| Street (mostly lamps, reach 1,300 m) | 1,954 | 68,096 |
| Grove trees | 1,059 | 44,474 |
| Traffic lights | 110 | 21,340 |
| Vending, boxes | 11 | 4,318 |

Sixty-five distinct items are drawn there, so about 65 prop draw calls on top of the shell's 16. Low power: 48 items.

**Two gaps I found:**

1. The line does not count interiors. Insides drawn behind windows (#629) and a furnished office floor (up to 63,000 triangles) are outside `cityLine`. Real frames near a door are heavier than the line says.
2. There is no committed draw-call or GPU-memory baseline. `npm run perf:city` (`tools/perf/city.ts`) reports both, with a `--phone` mode. Slice 0 records one.

---

## B. Inventory

Triangles and sizes are read from each GLB's JSON chunk (measured). Sizes are width by height by depth in metres. Nothing in any pack has a texture.

### B1. What we have

| Pack | Models | Triangles | Raw GLB |
|---|---|---|---|
| Low Poly City Mega Kit | 151 | 248,330 | 13.5 MB |
| Low Poly Japanese Street | 47 | 73,291 | 3.9 MB |
| River City | 100 | 456,650 | 24.5 MB |
| VFX kit (Godot scenes and shaders, no meshes we can load) | 33 effects | n/a | reference only |

Design-time add-ons, read for their parameters only:

- **Mega Kit add-on**: floors 1 to 20; width and depth 3 to 16 m; **floor height 2.4 to 4.5 m**; nine wall colours; ground floor plain, shopfront, arcade or glass lobby; roof flat with parapet or gable; 1 to 8 windows a floor; balconies; furnished interior by use; **shop sign text**. Also vehicles, tiles, props and interior pieces.
- **Japanese Street add-on**: any of the 47 models; a shop of a chosen kind at width 5 to 8 m; a machiya at 4.5 to 7.5 m with or without a curtain; a whole street by seed. Japanese lettering ships as ready meshes, so no font is needed.
- **River City add-on**: described in its README (14 tower types by floors, size and glass colour; old town houses). **It is not in the folder David extracted**, only the models. Needed for slice 5b; see E6.

### B2. Mapping to our city

**Cars (River City `vehicles_city`): all six in.**

| Model | Triangles | Size | Nodes | Our kind |
|---|---|---|---|---|
| city_hatch | 4,706 | 2.08 x 1.50 x 4.04 | body, 4 doors (swing), 4 wheels | car |
| city_ev | 5,164 | 2.04 x 1.52 x 3.89 | body, 4 doors (swing), 4 wheels | car |
| old_town_classic | 6,316 | 1.99 x 1.47 x 4.49 | body, 2 doors (swing), 4 wheels | car |
| city_sedan | 5,582 | 2.08 x 1.47 x 4.79 | body, 4 doors (swing), 4 wheels | sedan |
| city_taxi | 5,566 | 2.08 x 1.69 x 4.79 | body, 4 doors, 4 wheels, lit roof sign | sedan, rare |
| city_van | 5,712 | 2.39 x 2.04 x 5.04 | body, 2 swing + 2 sliding doors, 4 wheels | van |

What the files hold (measured):

- **Doors** are separate nodes pivoted on the hinge line (x about ±0.9 m).
- **Wheels** are separate nodes pivoted at the hub, y about 0.32 m. **Each wheel is 712 to 904 triangles, so wheels are 51 to 57% of every car.**
- **Interior**: seats and dash are in the body mesh. Empty nodes mark seats and exits.
- **Materials** are named by role: `<Car>_Paint`, `_Accent`, `_Seat`, `_Rim`, `Tire`, `Chrome`, `Headlight` and `Taillight` (emissive), `FlyerGlass` (30% alpha blend), `Plate`, `DashScreen`.
- **Front**: the front wheels sit at -z in the file, though the README says +z. The bake turns them 180 degrees. **Verify on the first bake.**
- **Driver's seat** is on the file's -x. `kitView.ts:10-12` mirrors x on load, so in game the wheel is on the right, which suits a Japanese street. Verify, and keep or flip on purpose.

**Street props.**

| Our item today (triangles) | Kit candidate (triangles, size) | Note |
|---|---|---|
| street/lamp (our own T-lamp) | Mega `street_lamp` (108; 5.9 m), River `lamp_future` (128; 8.2 m), `lamp_old` (212; 4.9 m), JS `street_light` (124; 6.6 m) | `lamp_future` downtown, JS light on low-rise streets. Bake to our 7.5 m |
| lights/signal (1,132) | Mega `traffic_light` (276; 3.4 m) | Bake to 6.5 m with an arm, or keep ours. **Biggest single saving** |
| lights/crossing (924) | Mega `traffic_light` on a short pole | |
| street/bench (328) | Mega `bench` (132), `park_bench` (48), JS `bench` (132), River `bench_old` (132), `bench_future` (40) | |
| street/bin (228) | Mega `trash_bin` (156), JS `trash_bins` (1,376: simplify or skip) | |
| street/shelter (432) | Mega `bus_stop` (524), JS `bus_stop` (926) | |
| vending/vending (729) | JS `vending_machine` (1,563) | Heavier. Bake a stand-in or keep ours |
| street/postbox (176) | JS `mailbox` (140), `phone_booth` (1,622) | The phone booth is right for 2009 |
| street/cone, barrel, jersey, fence, sawhorse | Mega `traffic_cone` (100), `bollard` (72), `barrier` (180), `barrel` (236), `fence_section` (228) | |
| street/cafe (1,352) | River `cafe_terrace_old` (1,002; 9.8 m), `cafe_terrace_future` (886; 20 m) | Plazas |
| street/aboard (232) | JS `sign_board` (1,336, real 3D lettering) | Simplify |
| hydrants (removed in #755) | Mega `fire_hydrant` (304) | Back if wanted |
| boxes kit | Mega `crate` (60), `box_stack` (72), `pallet` (144), `pallet_stack` (240), `barrel_stack` (660) | Evacuation heaps, depots |
| planter (shell box) | Mega `planter` (44), JS `potted_plants` (272), `hedge` (112), Mega `hedge` (24) | |
| new | JS `bicycle` (468), `scooter` (296), `ac_unit` (72), `utility_pole` (1,102; 10.5 m), `traffic_mirror` (820), `lantern_paper` (728), `stone_lantern` (176), `block_wall` (216), `bamboo_fence` (716) | Lived-in dressing for low-rise streets. Poles: see E7 |
| new | Mega `stop_sign` (324), `speed_sign` (344) | English road signs |
| plazas and parks | River `bandstand` (314), `rotunda` (1,416), `statue` (158), `ring_sculpture` (710), `solar_tree` (566), `park_gate` (400), `park_fence_12m` (824), `playground` (266); Mega `gazebo` (664), `playground` (276) | Superblock parks, the avenue's square |
| depots and hold edges | Mega industrial: `container_20ft` (380), `container_40ft` (560), `forklift` (404), `floodlight_mast` (984), `guard_booth` (486), `wall_concrete` (48), `fence_gate` (312), pipes (232 to 348) | Round UN Spacy depots (#446) |

**Trees.**

| Kit | Models (triangles, height) |
|---|---|
| JS | `sakura_tree` (288; 5.8 m), `maple_tree` (132; 4.8 m), `pine_niwaki` (220; 4.3 m), `bamboo_clump` (1,914; 6.5 m) |
| River City | `tree_city_0/2/4` (600; 7 m), `tree_future_0/1/2` (238 to 318; 6 m), forest leaf and pine (73 to 92) |
| Mega Kit | `tree` (64; 4.3 m), `tree_round` (44; 2.9 m) |

The street tree today is the sealed Lux grove, which David picked on #632 and #662 two days ago. **My call: keep it** and add sakura, maple and niwaki as accents. See E5.

**Roads.** Mega Kit tiles are 12 by 12 m for a two-lane road (7 tiles, 12 to 492 triangles). Japanese Street pieces are 8 by 5.9 m for a narrow lane (2 pieces).

**Buildings.**

| Source | Models | Triangles each | Footprint, height | Use |
|---|---|---|---|---|
| JS shops (ramen, cafe, bakery, greengrocer, flowers, books, barber, laundromat) | 8 | 2,464 to 6,424 | about 6.3 x 9.5 m, 6.7 to 8.3 m | **Shopfront relief** and Japanese signs, cut from the front |
| JS machiya_house, machiya_shop | 2 | 2,080 to 2,350 | about 6 x 10.5 m, 7.6 m | Lattice fronts, tiled eaves |
| JS konbini | 1 | 4,288 | 12.2 x 11.2 m, 5.4 m | Shopfront, pole sign |
| JS apartment, house_modern | 2 | 1,222 to 5,816 | up to 13.3 x 8.8 m | Gallery and balcony relief |
| Mega Kit exteriors (townhouse, rowhouse, apartment a to d, panel blocks, offices, corner shop, kiosk) | 19 | 672 to 6,008 | about 6 to 13 x 8 to 10 m, 13 to 31 m | **Upper-storey relief**: surrounds, balconies, bands, parapets |
| Mega Kit towers (tower_glass, tower_glass_l, tower_slim, office_tower) | 4 | 1,540 to 3,272 | about 10 x 11 m, 51 to 73 m | Curtain-wall fins and mullions, roof plant |
| Mega Kit furnished buildings | 13 | 2,684 to 7,262 | small | Furniture layouts as reference |
| River City skyscrapers | 16 | 832 to 15,456 | **28 to 41 x 12 to 35 m, 97 to 275 m** | The only buildings that fit our lots. Crowns, fins, podiums; see E2 |
| River City old town houses | 10 | 2,968 to 6,813 | 6 to 12 x 13 to 14 m, 16 to 24 m | Gables, bay windows, flower boxes |
| River City town_hall | 1 | 9,669 | 30 x 20 m, 44 m | A superblock "hall" candidate (E2) |
| River City venues with interiors | 10 | 4,900 to 29,094 | 12 to 81 m wide | Furniture sets cut out; tower_lobby (46 x 24 m, 8,010) for podium lobbies |

**Interiors (Mega Kit `interiors/`, 28 models, 3,548 triangles in all).**

| Piece | Triangles | Size |
|---|---|---|
| wall | 24 | 3.0 x 2.8 x 0.18 |
| wall_door | 176 | 3.0 x 2.8 |
| wall_window | 120 | 3.0 x 2.8 |
| wall_half | 36 | 3.0 x 1.15 |
| corner_post | 12 | 0.15 x 2.8 |
| floor_wood / floor_tiles | 84 / 132 | 3 x 3 |
| ceiling | 36 | 3 x 3, with a lit panel |
| Living room: sofa, armchair, coffee_table, tv_unit, bookshelf, rug, floor_lamp, potted_plant, wall_art | 24 to 768 | |
| Kitchen: counter, sink, stove, fridge, wall_cabinet, dining_table, dining_chair | 60 to 380 | |
| Bedroom: bed_double, nightstand, wardrobe, dresser | 96 to 180 | |

These are far lighter than the office pack's pieces.

**Signs.** JS shop signs and curtains are real 3D Japanese text inside the shop meshes. All brand names are made up. Standalone: JS `sign_board` and the konbini pole sign, Mega `price_totem` (2,712), and the Mega add-on's shop sign, which takes our own English text.

### B3. Missing

| Missing | What to do |
|---|---|
| Facade pieces on our grid (4 m storey; 2, 3, 4.5, 6 and 8 m bays) | Generate at design time with the add-ons at floor height 4.0 and slice per bay (slices 4 and 5) |
| Round, chamfered and wedge walls | Relief on flat facets only; a drum keeps its painted glass. Chamfer corners and slopes stay bare |
| Road pieces for 26 to 64 m streets and the diagonal | None. Keep ours (slice 3) |
| Tram, stations, catwalks, lifts, shutters | None. Ours stay |
| Office furniture | None in these packs beyond a few desks inside buildings. The LAYERLAB pack stays |
| Rubble, wrecks, broken pieces | None. Ours stay; car rubble is made in code or cut from crates (slice 1) |
| Story signs | Ours, always |
| The River City add-on | Not extracted (E6) |

### B4. Excluded, and why

| Excluded | Why |
|---|---|
| River City `people` (6 rigged) | Canon: the city is evacuated, no civilians (#331, `Canon.md`) |
| River City `vehicles_flying` (10) | Off canon for 2009 |
| River City `vehicles_supercars` (10) | Tower's default; ten race cars read as another game. I do not argue otherwise. One exception offered in E4 |
| JS `kei_car`, `kei_truck` | David's answer 7 |
| Mega Kit `vehicles` (12) | Answer 7: all cars from River City. 7,800 to 10,600 triangles each. Bus, ambulance and police SUV offered in E4 |
| Water: Mega `water`, `river_bank`, `park_pond`, bridge pieces; River `bridge_arch`; both fountains | The task's exclusion. The hold's floor is a deck, nothing goes below the street |
| Kit road tiles (Mega 7, JS 2) | Wrong scale; tile joints would put squares on the asphalt (#331) |
| JS `torii`, `shrine_small`, `sento` | Invented religious and landmark content with no source. Held back unless David wants a shrine in a park |
| Mega `gas_station` set (18) | Needs a lot type we do not have. Appendix |
| Mega `silo`, `smokestack`, `factory`, `hangar`, `warehouse`, `gantry_crane`, `tank_horizontal` | Heavy industry inside the hold has no source. Small industrial props are in |
| Mega `lot_house_a` to `d`, `house`, River `gas_station_retro`, `ev_charging_station`, `car_showroom` | Whole lots that fit no lot of ours; EV branding is off period |
| Night-mode materials (`_lit`, `RC_led`, neon) | The hold is lit as day. Lit parts stay lit only where a lamp or screen makes sense |
| Any pack file or add-on source in git or `public/` | Licence. Only baked kits ship |

---

## C. The plan: slices in order

**Order**: 0 groundwork, 1 cars, 2 street props, 3 roads, 4 low-rise facades, 5 towers, 6 glass and destruction, 7 interiors, 8 signs, 9 landmarks (waits on E2).

**Changes from the suggested order:**

- I added **slice 0**. Every later slice needs a baseline, a tint slot and a pack entry.
- **Slice 2 moves ahead in importance**: its triangle saving is what pays for slices 4 and 5.
- Slice 6 stays where suggested, but its **regression half is an acceptance gate inside slices 4 and 5**. Slice 6 itself is the "get better" half.
- Signs stay last, but the rule protecting story signs is enforced from slice 4.

**Rules for every slice:**

- **Switch.** Ships as standard with one URL word and one Options > Experimental `choice()` entry in `src/core/experiments.ts`, first option the new look, second "Old". Pickers go in `src/core/city/pick.ts`. The old path and its kits stay committed until David says delete.
- **Streams.** A new random draw goes on its own seeded stream (`seed * k + issue`, as `dressing.ts:412` does), so streets, lots and pickups never move.
- **Licence.** Raw files stay under `assets/private/eh98/`. Kits are `private: true`. The tracked-file test in `tools/assets/kit.test.ts` gains the eh98 paths.
- **Tests.** A seeded sample in `*.test.ts`, the exhaustive case in `*.sweep.test.ts`, shared checks in `*.checks.ts`. Each iterates every kind, mode and tier, not one example.
- **Visuals.** The `visual` job goes red on purpose. Accept baselines in the same PR with the expected, actual and diff images.
- **Taste.** Colour-lighting, silhouettes and pacing guesses ship and are logged in `Taste.md`. Materials, UI and audio go to a card.

### Slice 0. Groundwork: baseline, tint slots, pack entries (#1043)

**What changes**

- Record the baseline with `npm run perf:city -- --json --breakdown`, and again with `--phone`: draw calls, active meshes, triangles and GPU time at the bench's poses, old look.
- Extend `MaterialStyle` (`tools/assets/kits.ts:24`) with `slot?: 'wall' | 'trim' | 'glass' | 'body' | 'accent'`. The bake writes the slot as a per-vertex tag, as `carVertexTags` does today (`carPaint.ts:157`).
- Generalise the prop shader's `CAR_TINT` path to "slot tint": tagged vertices take the instance's tint (`propShader.ts:29-32`, `kitView.ts:470-475`).
- Add `tools/assets/eh98.ts`: one table from each pack's material names to our palette or a slot. The names are semantic (`WallSlate`, `GlassTower`, `JS_ClothRed`, `RC_frame_dark`), so this is a table, not per-model work.
- Add a config hash per kit to `kits.json`, and refuse to keep a kit whose hash changed. This closes the known gap in `assets/private.md`.
- Add `assets/private.md` and `CREDITS.md` entries (no attribution is required; we still say where it came from).

**Files**: `tools/assets/kits.ts`, `kit.ts`, new `eh98.ts`, `src/render/city/propShader.ts`, `kitView.ts`, `src/core/city/carPaint.ts`, `assets/private.md`.

**Must not regress**: nothing visible changes. `assets:verify` passes byte for byte for every existing kit. `carPaint.test.ts`, `propShader.test.ts` and `kitView.test.ts` stay green.

**Tests**: for every existing kit, its baked bytes are unchanged; every slot name round-trips through the bake.

**Switch**: none. **Budget**: zero. **Risk**: low; the shader change touches every prop, so the visual job is the check.

### Slice 1. Cars (#1044)

**What changes**

- New private kit `rivercars` from `RiverCity/models/vehicles_city/`.
- Per car, the bake makes:
  - `<car>`: doors shut, one mesh, **3,500 triangles or fewer**. Wheels are rebuilt at design time as a 16-sided tyre and flat rim (about 150 triangles each, not simplified by the decimator). Interior faces are dropped because the glass bakes opaque.
  - `<car>.open`: the driver's door swung about 60 degrees on its own pivot, interior kept. About one car in six, more in the jams. This is the "door left open" cut from #336 (`CutList.md`).
  - `<car>.far`: the 36-triangle hull, as today (`carHull`, `kit.ts:519`).
  - Door and wheel pivots written to `kits.json`, so a later drivable-car ticket needs no re-bake. Not used at runtime in this slice.
- Material table: `*_Paint` to slot `body`; `*_Accent` to `accent`; `Headlight`, `Taillight` and `TaxiSign` lit and tagged as lamps for the hazards (`carPaint.ts:145`); `FlyerGlass` to an opaque dark glass.
- `CARS` (`kits.ts:96`) becomes: car = hatch, ev, classic; sedan = sedan, sedan, taxi; van = van.
- `ITEM_SIZES`, `ITEM_TRIANGLES`, `REACH`, `STAND_INS` and `CAST_REACH` gain the kit.
- `carPaint.ts` `BODY` gains the six. The taxi keeps its yellow.
- **Destruction per answer 7.** At 12 damage the car blows as today, then **the instance is swapped for a rubble item** (`rivercars/rubble-a` to `-c`, 40 triangles or fewer each) and a scorch mark is laid through the wreck-scorch pool (`src/core/combat/wreckScorch`, #788). The charred-wreck tint (`CHARRED`, `kitView.ts:353`) is no longer used for cars.
- The blown car's box leaves the world: no CAR-layer box, no run-through body, no cover. Its alarm and hazards stop, as today.
- The dent stage (#387) and stomp squash are unchanged.

**Files**: `tools/assets/kits.ts`, a new design-time script `tools/assets/blender/rivercars.py`, `src/core/city/kits.ts`, `budget.ts`, `carPaint.ts`, `carBlast.ts`, `breakables.ts`, `breakThrough.ts`, `dressing.ts` (`carItem` `:559`, `parkedCars` `:411`), `evacuation.ts`, `src/core/world/city.ts` (`placementBoxes` `:195`), `src/render/city/breakablesView.ts`, `carFireView.ts`, `wreckScorchKit.ts`, `pick.ts`, `experiments.ts`.

**Must not regress**

- Cars as cover and as obstacles; dent, alarm, hazards; paint variety (#366); aprons, medians, tunnel mouths and tram stairs kept clear.
- **New behaviour to prove**: after a blast nothing solid is left.

**Tests**

- `carPaint.test.ts`, `tools/assets/carPaint.test.ts`: for **every** car item and every stand-in, body, accent and lamp vertices are found, and no glass or tyre vertex is tinted.
- `tools/assets/parked-shape.test.ts`: every car's baked box against its `ITEM_SIZES`.
- `carBlast.test.ts`, `carGunfire.test.ts`: for every car item times every cause (round, missile, dumbfire, stomp, slam): dent, blast, then rubble item in place, scorch laid, box gone.
- `src/core/world/contact.sweep.test.ts` and `occlusion.sweep.test.ts`: a blown car's spot is clear for **every body kind and every weapon use**.
- `breakThrough.test.ts`: no slow-down at a blown car.
- `dressing.sweep.test.ts`, `aprons.sweep.test.ts`, `evacuation.test.ts`: with both car sets, every seed in the sweep.
- `src/core/world/world.test.ts`: `golden.ts` must not be regenerated. Run the golden comparison under `?cars=old`; add a second pinned fingerprint for the new car boxes.
- `tools/assets/kit.test.ts` budget frames re-pinned.

**Switch**: `?cars=old`, Experimental "Cars: River City | Old". The five old kits stay committed until David decides.

**Budget**: cars spend no more than today, about 106,000 triangles in the worst desktop frame and about 49,000 on low power. Mean car 3,500 or less (today 3,443). Draw calls: at most 18 car items in view (today about 10). Download about 120 KB (estimate from today's 3.2 bytes a triangle).

**Risks**

- The wheel rebuild must still read as a wheel. #330 found simplified cars lost their wheels and lamps, so it is a rebuild, not a decimation, and a side-by-side image goes in the PR.
- Opaque glass hides the interior David liked. The open-door cars show it. If he wants see-through glass that is a transparency pass with its own cost.
- **This reverses #479's wreck** ("burns out to a charred wreck that stays"). Answer 7 is David's own word, so it needs no card, but the PR must say so and `Taste.md` must record it.
- Front direction and driver's side: verify on the first bake.

### Slice 2. Street props, furniture, trees (#1045)

**What changes**

- New private kits `megaprops`, `jsprops` and `rcprops` from the B2 table.
- `dressCity` picks items by **street character**, a new pure function `streetCharacter(layout, street)` on its own stream:
  - `downtown`: boulevard, avenue and the middle. River City future lamp and bench, Mega Kit props.
  - `shotengai`: 26 m streets where most buildings are 28 m or lower. JS street light, vending machines, bicycles, scooters, potted plants, mailbox, phone booth, lanterns.
  - `plain`: the rest. Mega Kit set.
- Every swapped item is baked to **the old item's footprint class** (`clearAs`, the pattern at `dressing.ts:139`), so nothing else shifts and post boxes change only by measured size.
- The lamp stays our lit, far-reaching lamp on low power and beyond 300 m. Near, it is the kit lamp baked to 7.5 m.
- The traffic light is the Mega Kit one baked to our 6.5 m with an arm, or stays ours if the bake reads badly.
- Trees: grove stays. `jsprops` adds sakura, maple and niwaki as accents: about one planter tree in five on shotengai streets, and clusters in parks. They join `TREE_KITS` (`kits.ts:80`) so they fall, burn and char like the others.
- Plazas, parks and the square get one landmark each (bandstand, rotunda, statue, ring sculpture) by `spread` (`placement.ts:64`).

**Files**: `tools/assets/kits.ts`, `src/core/city/kits.ts`, `budget.ts`, `dressing.ts`, `breakables.ts` (`POLES`, `breakKindOf` `:54`), `treeFire.ts`, `src/render/city/props.ts`, `contact.ts`, `pick.ts`, `experiments.ts`.

**Must not regress**: breakable props and trees (lean, fall, burn); posts as collision (#412); walking room at tram stairs and doors; contact shading; evacuation dressing (#376).

**Tests**

- `breakables.test.ts`: **every item of every kit** has a break kind or is listed as unbreakable on purpose.
- `dressing.sweep.test.ts`: for every seed in the sweep and both tiers, nothing stands in a doorway, apron, tram stair or footbridge foot.
- `budget.test.ts`: every casting kit's shadow reach sits inside its draw reach, for every new kit.
- `treeFire.test.ts`: every tree item burns and chars.
- `lamps.sweep.test.ts`, `contact.test.ts`, `src/core/world/*.sweep.test.ts` re-run.

**Switch**: `?streetprops=old`.

**Budget**: **must save.** Target for the worst desktop frame: street 68,000 down to 45,000 or less, lights 21,000 down to 6,000 or less. That is about 38,000 freed on a desktop and about 12,000 on low power. Draw calls: at most 30 prop items in view per character (today about 45 non-car items).

**Risks**

- Mecha-scale streets make real-size props look sparse. Density is a pacing guess to log.
- Utility poles inside a ship (E7).
- Three small kits instead of one means three fetches. Bundle to one `streetkit` file if the request count shows up in boot time.

### Slice 3. Road and sidewalk surfaces (#1046)

**What changes**

- Asphalt stays ours (#331). Kit road tiles are not used (B4).
- What the kits lend is **paint and small detail**, all in our lane-paint mesh or as flat instanced decals:
  - a Japanese stop line and the painted stop word at shotengai junctions;
  - zebra crossings in the kit's proportions;
  - a green walking strip along narrow streets;
  - gutter grates and manhole covers as flat decals of 8 triangles or fewer (the kit manhole is 432 triangles);
  - kerb drop at crossings.
- Sidewalk paving gets a second shader pattern for shotengai streets (small square pavers). A box-filtered pattern like `P.paving`, no texture.
- Bollards and planters at the square and plazas ride with slice 2.

**Files**: `src/render/city/build.ts` (`lanes` `:1264`, `wayLanes` `:1387`, `arrow` `:1537`, `ground` `:411`), `geometry.ts` (`P`), `shader.ts`, `src/core/city/ground.ts`.

**Must not regress**: the pilot's ground (`footGround`), bullet holes and scorch lying on the visible ground (#483), the no-squares verdict, lane paint louder than asphalt.

**Tests**: `ground.test.ts`, `floor.sweep.test.ts`, `seams.sweep.test.ts`, `coplanar.test.ts` (no z-fighting between paint, decals and paving); `asphalt.test.ts` unchanged; a new check that every decal lies inside a road or sidewalk slab for every seed in the sweep.

**Switch**: `?roads=old`.

**Budget**: lane paint 12,500 to 15,000 or less. No new draw call (decals ride the paint mesh).

**Risks**: this is the thinnest slice. If David expected kit roads he will be surprised: say so in the PR. The new paving pattern is a materials call, so it gets a card.

### Slice 4. Building exteriors, low-rise Japanese street (#1051)

**What changes**

- New module `src/core/city/relief.ts`, engine-free: for a building, the list of relief `Placement`s on its flat wall faces.
- It reads only the layout and `facade.ts`: for each face, for each bay and storey the table gives, one piece whose opening is that pane. It has its own stream.
- New sealed-or-private kit `relief-low`, made at design time by `tools/assets/blender/relief_low.py`. Blender runs headless with the add-on loaded from `assets/private/`; nothing is copied.
  - Mega Kit buildings generated at **floor height 4.0** with windows spaced to our bays, then sliced into one-bay by one-storey pieces with the wall face removed: surround, sill, lintel, balcony, AC unit, flower box, band course.
  - JS shops and machiya scaled 4/3 (a 2.0 m door becomes 2.67 m; our street door is 2.7 m). The front 0.3 to 1.2 m is sliced into **shopfront kits** per 6 m `SHOP_BAY`: fascia and sign, awning or noren curtain, lanterns, vertical sign, door frame.
  - Roof pieces for buildings 20 m or lower: tiled eaves along the street edge, a gable end cap, a parapet with railings, in lengths of 2, 4 and 8 m.
  - Each piece has a `.far` of 12 triangles or fewer, or none.
- Each piece declares its opening in `kits.json`. A test holds every opening to its facade row.
- Runtime: one `InstanceSet` for relief, the same class the props use. Pieces take the building's wall colour through the `wall` slot and a shade of it through `trim`. Cloth, signs and wood keep baked palette colours.
- Reach 120 m desktop, 70 m low power. **Past it the painted facade is all there is**, as today. The Bayer dissolve hides the handover.
- Only faces turned toward the eye are uploaded (one dot product per face, at gather time).
- The far painted facade is unchanged, so the roofscape from a fighter is unchanged.
- Which buildings: flat faces of box, stepped, podium and block parts 28 m or lower on shotengai and plain streets. Round, chamfer and wedge parts get roof-edge and ground-floor pieces only.
- **Variety without boxiness**: per building a seeded "dress" (plain modern, balcony block, machiya front, tiled shophouse, panel block) picks the piece family, the roof edge and the shopfront kinds. Two neighbours never share one (the `RoofMemory` trick, `roofs.ts`).
- Awnings today (`build.ts:815`) are replaced by kit awnings where a shopfront kit supplies one.
- **Acceptance gate (answer 9)**: no piece covers a pane, a street door, a bridge door, a far-door mark, a poster or a story sign.

**Files**: new `src/core/city/relief.ts`, `relief.checks.ts`, `relief.test.ts`, `relief.sweep.test.ts`; `src/render/city/reliefView.ts`; `biome.ts`; `kitView.ts` (facing cull, slot tint); `budget.ts`; `kits.ts`; `tools/assets/kits.ts`; `tools/assets/blender/relief_low.py`; `pick.ts`; `experiments.ts`. `facade.ts`, `glass.ts`, `interior.ts`, `ruin.ts` and `build.ts` are **not edited**, except `shellLayout` dropping the awnings a shopfront kit replaces.

**Must not regress**

- Glass breaks exactly where it is drawn; shutters open; the door cut shows the lobby; windows show rooms (#629); enemy sight through windows (#731).
- Footbridge doors (#866); far doors (#923); cornices; double-height lobbies (#633).
- Story places: RECORDS, RADIO, WHITE DRAGON, Miss Macross posters.

**Tests**

- `relief.checks.ts`, sampled in `relief.test.ts` and exhaustive in `relief.sweep.test.ts`. For **every facade, with and without shops, with and without a tall lobby, both face ends, every dress**:
  - each piece's opening contains its pane (`windowRects`), within 2 cm;
  - no piece's box crosses a street door (`streetDoorsOf`, `interior.ts:1435`), bridge door, end door, poster, shop sign or cassette site sign;
  - no piece stands out past the sidewalk's clear walking width or into a tram stair;
  - the same seed gives the same relief;
  - with the switch off the placement list is empty.
- `glass.test.ts`, `glassFrames.sweep.test.ts`, `glassCorners.sweep.test.ts`, `glassDoors.sweep.test.ts`: unchanged and green, proving the tables did not move.
- `shutters.test.ts`, `farDoors.sweep.test.ts`, `bridgeDoor.sweep.test.ts`, `tallLobby.test.ts`, `src/core/cassette/*.sweep.test.ts` re-run.
- A budget check beside `budgetSweep.ts`: shell plus kits plus relief under the lines on the heaviest seeds, both tiers.

**Switch**: `?relief=old` (no relief, the old awnings back).

**Budget**: up to 35,000 triangles desktop and 15,000 low power in the worst frame, 25 draw calls and 12. Mean piece 24 triangles or fewer. Download 150 KB or less.

**Risks**

- **The biggest of the project: does relief on painted walls read as "kit buildings" to David?** It is the cheap, safe reading of answer 2. Show him two streets side by side before building the rest (E1).
- Slicing generated buildings is real Blender work. Estimate two to three days of script and review, by eye.
- Ink density: fine relief inked at 40 degrees can scribble (`kitView.ts:53-56` notes this for foliage). Give relief its own crease angle.
- The 4/3 scale makes kit trim chunky next to real-size props. Judge in play; a silhouettes guess to log.

### Slice 5. Building exteriors, towers and downtown (#1052)

**What changes**

- Kit `relief-tower`, same machinery, for parts taller than 28 m and the `curtain`, `fins`, `ribbon` and `banded` facades:
  - mullion fins and spandrel bands from the Mega Kit glass towers and office tower, generated at 4.0 m floors;
  - podium fronts and glass lobby frames (ground floor "glass" and "arcade" options; River City `tower_lobby` entrance canopy);
  - **crowns**, cut from River City towers that are rectilinear at the top: `tower_grid` (setbacks and mast), `tower_fins` (bronze fins, light crown), `tower_stack`, `tower_wedge` (sloped solar roof), `tower_terrace` (garden terraces), `tower_pixel` (balconies). A crown is one item sized to a roof class and stood on the top part by its footprint.
- Storeys repeat, so tower relief stacks: one fin piece a bay, scaled in y by whole storeys (a new `rise` stretch beside `stretch`, `dressing.ts:44`). A 40-storey face costs one instance a bay, not 40.
- Crowns join `ownersOf` (`ruin.ts:431`) so they fall with the building, and are counted in `MAX_TOP` clearance (`layout.ts:64`).

**Files**: as slice 4, plus `src/core/city/roofs.ts` (a crown takes the place of a roof recipe; beacons stay on top), `ruin.ts` (owners).

**Must not regress**: as slice 4, plus roof exits and headhouses (#409), helipads, warning lights, the beacon's roof sites (`src/core/beacon/site.ts:55`), the shop roofs' billboards (`src/core/cassette/shopRoofs.ts`), airspace under the girders.

**Tests**: slice 4's checks over the tower dresses. Also:

- `roofs.test.ts`, `roofexit.test.ts`, `slantRoof.sweep.test.ts`: a crown never covers a headhouse door, a helipad, a billboard's legs or a beacon site, for every roof type and archetype.
- `bridgeClearance.test.ts`: nothing rises past `MAX_TOP`.

**Switch**: `?towers=old`.

**Budget**: up to 25,000 triangles desktop and 10,000 low power on top of slice 4 (60,000 and 25,000 together). Crowns 1,500 or less each, at most six in reach, with a 60-triangle `.far` to 1,100 m so the skyline keeps them. Fifteen draw calls desktop, 8 low power.

**Risks**

- Crowns need separating from single-mesh towers by hand in Blender.
- River City's glass is dark blue-grey; ours is tinted to the building (#432). Fins take `trim`, glass stays ours.
- A crown seen from a fighter is where a pop would show. The far stand-in is not optional.

### Slice 6. Glass and destruction on the new exteriors (#1291)

The no-regression half already gates slices 4 and 5. This slice is the "get better" half.

**What changes**

- **Relief reacts to damage**:
  - wounded: pieces on the hurt building char (the `burnt` attribute, already used for trees) and a seeded third of balconies, awnings and AC units hang tipped (the `tip` pose, `dressing.ts:49`);
  - rumbling: pieces shake with the shell;
  - fallen: pieces sink with the building (the poser writes the sink offset) and are gone with the rubble.
- **Glass gets depth**: a broken pane's dark hole sits behind a real surround, so the hole reads as a hole. The overlay is unchanged. Its pull toward the eye (`OVERLAY_PULL`, `glassView.ts:74`) is checked against the surround's depth so a frame never clips the crack web.
- **Awnings and curtains break**: a round or blast tears a shopfront's cloth (a swap to a `.torn` item of 20 triangles or fewer).
- **Building rubble gains kit debris**: up to four relief pieces of the fallen building lie tipped on the heap, counted inside the building's own triangle count as the slabs are (`rubble.ts`).
- **Cover is unchanged**: relief has no collision, by design. One collision truth.

**Files**: `src/core/city/relief.ts` (poses by ruin stage), `ruin.ts` (events out), `src/render/city/ruinView.ts`, `reliefView.ts`, `glassView.ts` (depth check only), `rubble.ts`.

**Must not regress**: every stage of `ruin.ts`; the collision coming down with the building; wrecked offices; ceiling lights; the "never costs more than it replaces" rule; dark jagged holes (#382); irregular shards (#565).

**Tests**

- `ruin.test.ts`, `ruinContents.test.ts`, `ruins.test.ts`: for **every archetype times every stage**, the relief of a fallen building draws nothing, and triangles after the fall are no more than before.
- New `relief.ruin.checks.ts` with a sweep: every piece of a building is owned by exactly that building, including pieces near a shared wall.
- `glassView.test.ts`: for every facade and dress, the overlay quad is nearer the eye than the surround's back and inside its opening.
- `breakables.test.ts`: torn awnings.
- `fxBudget.test.ts`: unchanged, because no new pool is added.

**Switch**: `?reliefdamage=off` as a kill switch. Under `?relief=old` there is nothing to damage.

**Budget**: zero net. Poses and swaps only.

**Risks**: ownership at shared walls and footbridges. Pieces that outlive their building would be the visible bug, so the sweep is the point.

### Slice 7. Interiors (#1290)

**What changes**

- Floor plans, stairs, lifts, shutters and collision stay exactly as they are (`interior.ts`, `stairFrame.ts`, `lifts.ts`, `shutters.ts`). The merged mesh stays as the skeleton for other floors and for buildings seen through windows.
- New kit `rooms` from the Mega Kit's `interiors/`, baked for our storey:
  - wall panels stretched **above 2.2 m only** to the 3.7 m clear height (a new bake option `raiseAbove`, so a door stays a door). This follows what the office pack's walls do today (`OFFICE_WALL_HEIGHT`, `tools/assets/kits.ts:250`);
  - `wall`, `wall_door`, `wall_half` and `corner_post` as partition cladding, placed along each partition with `stretch`. The inner doorway is 1 by 2.2 m (`interior.ts:81`). **Measure the kit door's opening at bake**; if it differs, the bake re-cuts it;
  - `wall_window`'s frame, without its wall, as the inside surround of each outer pane, sized to the pane from `windowRects`. The outer wall itself stays procedural, because its panes are the facade's;
  - `floor_wood` and `floor_tiles` as 4 m tiles in rooms, and `ceiling` tiles carrying the room's light. The ceiling's lit panel takes over from the procedural light and obeys `ceilingLights.ts` (#626).
- **On the eye's floor only**, plus what shows through the stair hole, exactly as `officeView.ts` does today (`:1-8`).
- New room uses and furniture: `living`, `kitchen`, `bedroom` join `RoomUse` (`office.ts:43`). They are picked for `open` and `corridor` plans in buildings marked residential (a seeded share of buildings 40 m or lower away from the boulevard) and laid out with the pack's 22 furniture pieces. That gives the city homes, which it lacks.
- Shops and lobbies get counters, tables, chairs, shelves and plants cut from the River City venues (cafe, bakery, restaurant, hotel, tower lobby) as a `venue` kit.
- The LAYERLAB office pack stays for office uses (E3).
- Wrecked floors: `wreck.ts` rules apply to the new items by size, not by name.

**Files**: `src/core/city/office.ts`, `furnish.ts`, `wreck.ts`, new `rooms.ts` (cladding placements), `src/render/city/officeView.ts`, `interior.ts` (skip a ceiling light where a kit tile carries it), `tools/assets/kits.ts`, `src/core/city/kits.ts` (`INDOOR_KITS` `:37`), `pick.ts`, `experiments.ts`.

**Must not regress**

- Every door reaches the stair on every floor; lifts and their buttons; shutters; roof exits; open wells; tall lobbies; slanted top floors (#714).
- The cassette's desk and stereo (`OWN_DESK`, `cassetteView.ts`), depot racks, supplies indoors, protoculture sites.
- Ceiling lights going out with damage; ceiling dust; wrecked offices; the first walk-up cost (#675).

**Tests**

- `office.sweep.test.ts`, `interior.sweep.test.ts` and `hold.sweep.test.ts` extended: for **every plan times every room use (old and new) times every archetype**, each door still reaches the stair and nothing stands in a doorway, lift landing, stair or street door.
- New `rooms.checks.ts`: every cladding panel lies on a partition, none crosses a doorway, an inside surround matches its pane, for every facade.
- `lifts.test.ts`, `liftButtons.test.ts`, `stairwell.sweep.test.ts`, `shutters.test.ts`, `openStair.test.ts`, `roofexit.test.ts`, `tramStair.sweep.test.ts` re-run.
- `wreck.test.ts`: for every new item, wrecked costs no more than standing.
- `office.timing.sweep.test.ts`: planning a floor stays inside its frame slice.
- `supplies.test.ts`, `protoculture.sweep.test.ts`, `src/core/cassette/sites.sweep.test.ts`: every pickup still reachable.
- Per-floor triangles at or under `FLOOR_TRIANGLES` (63,000).

**Switch**: `?rooms=old`.

**Budget**: per floor, at or under today's 63,000 (cladding 6,000, floor and ceiling tiles 20,000 desktop, furniture 15,000). Low power: no floor or ceiling tiles (the procedural floor stays), cladding and furniture only. Draw calls: at most 45 indoor items. Indoor kits about 120 KB, fetched on the first interior as today.

**Risks**

- The second biggest. Kit walls at arbitrary partition lengths will show stretched skirting. Cut panels at 1, 2 and 4 m as the office walls do.
- Residential buildings are a new idea inside the generator, on a new stream. Small, but it is content David has not asked for by name. A pacing and silhouettes guess to log.
- Kit ceilings carrying the light must not break #626. Test first.

### Slice 8. Signs (#1292)

**What changes**

- Kit signs as they come (answer 8): JS vertical signs, noren, lanterns and A-boards ride with the shopfront kits from slice 4. This slice adds the rest:
  - **English fascias** generated at design time with the Mega Kit add-on's sign text, one per `SIGN_LABELS` word (`layout.ts:458`), as relief items;
  - **Japanese partners**: a shop whose label has a JS counterpart (NOODLES and ramen, CAFE and coffee, BAKERY and bread, BOOKS and books, FLOWERS and flowers, MARKET and vegetables) gets that shop's Japanese sign beside the English one. Roughly one shop sign in three ends up Japanese or bilingual;
  - rooftop boards: the kit frame and legs under our lettered face.
- **Story signs stay ours and win every conflict**: RECORDS and RADIO fascias and rooftop boards (#655, #690), WHITE DRAGON, Miss Macross board and posters (#271), the far doors' marks, the beacon and radar marks (HUD, untouched).
- If David wants Japanese on a story sign (レコード, ラジオ), draw it as **baked glyph outlines** made at build time, never with a runtime font. A phone or the CI runner without a CJK font would draw boxes and break every baseline.
- The canvas atlas (`index.ts:496`) stays for our boards.

**Files**: `src/core/city/layout.ts` (only a label-to-kind map; the sign draws are not touched), `relief.ts`, `src/core/cassette/shopSigns.ts`, `signs.ts`, `boards.ts`, `src/render/city/index.ts` (`signMesh`), `shopBoards.ts`, `billboardView.ts`, `tools/assets/kits.ts`.

**Must not regress**: RECORDS and RADIO are readable and unique; WHITE DRAGON hangs once on the boulevard; Miss Macross shows no likeness; signs fall with their building (`signOwners`, `build.ts:327-336`); radar marks unchanged.

**Tests**

- `src/core/cassette/signs.sweep.test.ts`, `shopSigns.sweep.test.ts`, `shopRoofs.sweep.test.ts`, `boards.test.ts`: for **every seed in the sweep**, the record store and the radio shop each carry our sign, no kit sign overlaps or sits within 2 m of one, and no other shop says RECORDS or RADIO in either language.
- `billboard.test.ts`: posters stay clear of relief.
- A new check: every kit sign's label kind matches the shop's label, so no ramen sign hangs on a BANK.
- `ruins.test.ts`: kit signs fall with their building.

**Switch**: `?signs=old`.

**Budget**: inside slices 4 and 5's relief caps. A lettered 3D sign must be 150 triangles or fewer; the JS `sign_board` is 1,336 and must be re-made flat.

**Risks**

- 3D lettering is the heaviest thing in the Japanese kit for its size.
- Bilingual pairing is a taste call (ui or silhouettes, arguable). Ship the guess and log it.
- All Japanese text is the pack's made-up names. A native reader should glance at it once.

### Slice 9 (waits on E2). Landmark towers and prefab venues (#1294)

- Use River City's curved towers (twist, sail, taper, diagrid, round, needle) and the town hall as whole models on a few lots.
- A prefab carries its own part list in `kits.json` (stacked boxes and cylinders approximating its shape), and the layout uses those parts for that lot. Collision, interiors and glass then follow the prefab.
- This changes the layout generator, so it is a blocking decision, not a guess.

---

## D. Performance budget

**The lines stay**: 450,000 triangles desktop and 300,000 low power per frame, as committed (`fxBudget.ts:160`). "Mid phone" is the low-power tier (`isLowPower()`), benched with `perf:city --phone`.

**Proposed new lines** (to confirm against the slice 0 baseline): draw calls outdoors 220 desktop and 130 phone; street-side kit geometry on the GPU 25 MB desktop and 15 MB phone; street-side kit download 1.0 MB, none of it before first frame.

Today's draw-call and memory figures are **estimates** until slice 0 measures them. The triangle figures for today are measured.

### Desktop (worst street frame)

| After slice | Shell | Cars | Street props, lights, trees | Relief | Total of 450,000 | Draw calls (est.) | Street kit download |
|---|---|---|---|---|---|---|---|
| Today | 125,000 | 106,000 | 138,000 | 0 | 421,172 measured, with evacuation | about 110 | about 0.3 MB |
| 0 Groundwork | same | same | same | 0 | 421,000 | same | same |
| 1 Cars | same | 110,000 cap | same | 0 | 425,000 cap | +8 | +0.12 MB (old cars still shipped) |
| 2 Props | same | same | 100,000 cap | 0 | 387,000 | -15 | +0.10 MB |
| 3 Roads | +2,500 | same | same | 0 | 390,000 | 0 | 0 |
| 4 Low-rise | -1,000 (awnings) | same | same | 35,000 cap | 424,000 | +25 | +0.15 MB |
| 5 Towers | same | same | same | 60,000 cap | 449,000 | +15 | +0.15 MB |
| 6 Damage | same | same | same | same | 449,000 | 0 | +0.02 MB |
| 7 Interiors | indoor only: a floor at or under 63,000 as today | | | | unchanged outdoors | indoor 45 or fewer | +0.12 MB indoor, lazy |
| 8 Signs | same | same | same | inside the cap | 449,000 | inside the cap | +0.05 MB |

**That table ends 1,000 under the line with glass, lobbies and effects (about 14,000) still to fit. It does not close as written.** One of these must also land, and my recommendation is the first:

1. **Cars at 3,000 instead of 3,500** and car reach 110 m instead of 130 m: saves about 20,000. Wheels are over half of each car, so this is cheap.
2. Relief caps of 30,000 plus 20,000 instead of 35,000 plus 25,000.
3. Lamp reach cut from 1,300 m to 600 m with the kit lamp (the lit head stays far): saves about 15,000.

With the first: about **429,000 plus 14,000 = 443,000 of 450,000** desktop. The budget closes only with it. It goes into slice 1's acceptance, and the kit budget test (`tools/assets/kit.test.ts:259-287`) enforces each step.

### Mid phone, low power (worst street frame)

| After slice | Shell | Cars | Street props, lights, trees | Relief | Total of 300,000 | Draw calls (est.) |
|---|---|---|---|---|---|---|
| Today | 100,000 | 49,000 | 58,000 | 0 | 253,908 measured, with evacuation | about 80 |
| 1 Cars | same | 50,000 cap | same | 0 | 255,000 | +6 |
| 2 Props | same | same | 46,000 cap | 0 | 243,000 | -10 |
| 3 Roads | +2,500 | same | same | 0 | 245,000 | 0 |
| 4 Low-rise | same | same | same | 15,000 cap | 260,000 | +12 |
| 5 Towers | same | same | same | 25,000 cap | 270,000 | +8 |
| 6 to 8 | same | same | same | same | 270,000 | 0 |

Plus glass, lobbies and effects (about 10,300): about 280,000 of 300,000. **The phone tier fits with room.**

### How each slice stays inside

- **Instancing**: everything new is a thin instance through `InstanceSet`. One draw call per item, whatever the count.
- **Lighter copies at range**: cars keep the 36-triangle hull; crowns get a 60-triangle stand-in; relief has none and dissolves into the painted facade, which is the far copy and costs nothing extra.
- **Low power drops detail**: reach times 0.6 as today; relief reach 70 m and facing faces only; no interior floor or ceiling tiles; no open-door cars beyond 40 m; accent trees use their `.far` sooner.
- **First load stays seconds**: nothing new is fetched before the first frame. Street kits load in the background after the shell, as today (`props.ts:5-9`). Indoor kits load at the first interior. The shell alone is a complete city, the one David sees today.
- **GPU memory** (estimate): the prop shader gives every triangle three vertices at about 60 bytes each, so 100,000 source triangles of kit library is about 18 MB. Caps: street-side library 110,000 source triangles on desktop. Phones skip the tower crown full models and load stand-ins only (about 70,000).
- **CPU**: gathering instances every 20 m of eye travel (`props.ts:52`) grows with relief. The gather must be bucketed by tile so it only walks faces near the eye. Slice 4 measures it with `perf:city`.
- **What the line still does not count**: interiors behind windows and furnished floors. Slice 0's baseline should make that visible; folding them into `cityLine` is a follow-up ticket.

**Verdict.** Phones: yes, with about 20,000 triangles to spare and fewer than 30 added draw calls. Desktop: yes, but only if slice 2 delivers its saving before slice 4 lands and cars go to 3,000 triangles. The desktop line is the tight one, because its reaches are longer.

---

## E. Open questions for David

Calls I made myself are marked **my call**, so they proceed unless he objects.

**E1. What does "kit pieces replace how buildings look" mean for walls?** (blocking for slices 4 and 5)

| | A. Relief on our painted walls (my recommendation) | B. Kit wall modules replace the wall near the eye |
|---|---|---|
| Look | Our pastel wall and painted glass, kit surrounds, balconies, shopfronts, roofs, crowns | Real recessed windows and kit wall geometry |
| Glass, interiors, doors, destruction | Untouched | All four readers of the glass table and the rubble swap must be reworked |
| Triangles | 60,000 desktop | 150,000 or more; does not fit the desktop line |
| Undo | One switch | Weeks |

I would ship A's first street and show him two screenshots.

**E2. Landmark towers (slice 9).** River City's curved towers and town hall fit our lots as whole models but need the layout to take their shape. A: three to six landmarks a city. B: crowns only (slice 5). **My call: B now**, A as its own card once slice 5 is seen.

**E3. Office furniture.** Answer 5 says kit furniture. The LAYERLAB office pack was his choice on #317 and the kits hold almost no office pieces. **My call: keep it for offices**, kit furniture for homes, shops and lobbies. Say if the office pack should go.

**E4. Vehicles outside River City's six.** **My call: none.** Offered: the 80s wedge supercar as a rare car (the layout already calls its small car "the wedge"), and the Mega Kit bus, ambulance and police SUV as rare evacuation set pieces at 8,000 to 10,000 triangles each.

**E5. Trees.** **My call: keep the Lux grove** as the street tree (his pick on #632) and add sakura, maple and garden pine as accents. Say if the grove should be replaced.

**E6. The River City add-on.** Only the models were extracted. The add-on (`RiverCityKit.zip`, floors, size and glass colour per tower type) would let slice 5 generate towers at our 4 m storey instead of slicing finished ones. Is it in the download?

**E7. Utility poles, wires, a shrine, a bathhouse chimney.** They are what makes a street Japanese, and they are odd inside a starship. **My call: poles without wires on low-rise side streets only; no shrine, no bathhouse.** Tell me if either is wanted.

**E8. Low-rise heights.** Our lowest building is 16 m (four storeys). A real shop street is two or three. Allowing 8 to 12 m shophouse rows changes heights, which answer 2 says our generator keeps. **My call: do not change it.** Slice 4 dresses the bottom two storeys as the shophouse and lets the rest read as flats above. If he wants true two-storey rows, that is a layout card.

**E9. Committing baked kits.** The licence allows shipping "in rendered or compiled form" and forbids redistributing the source files. Our baked kits are merged, recoloured, Draco-compressed GLBs in a public repo, as the #318 kits are. **My call: private kits for props, cars and rooms; sealed** (as the grove is, #662) **for the relief and crown kits**, because those are closest to a reusable building library. Sealing costs nothing at runtime that we do not already pay. He should confirm, since it is his licence.

---

## F. Appendix: other packs worth a look for the city

- **Low Poly VFX kit** (on disk; Godot only, so nothing loads directly). Ideas to redraw in our soft-smoke system (#402), not assets to bake:
  - `explosion_barrel` and `explosion_big`: a staged blast (flash disc, ring, debris, smoke with delays) for the car blast in slice 1;
  - `dust_cloud` and `ground_slam`: building collapse and Battloid landings;
  - `metal_sparks` and `stone_chips`: rounds on cars and concrete;
  - `steam_vent`: hold-wall pipes (#670);
  - `burning_ground`: after a car blast.
  - Its shaders show how the pack fades solid puffs with dither rather than alpha, which is our #353 approach too. Any of it would need a share of `FX_BUDGET`, which is fully spent (`fxBudget.ts:58`), so each idea replaces an existing pool's look and adds none.
- **Mega Kit gas station set** (on disk, 18 models, 10,720 triangles): a corner petrol station as a new small lot type. A layout change; its own idea card.
- **Mega Kit industrial props** (on disk): containers, forklifts, floodlight masts and fences for the UN Spacy depots (#446) and the esplanade. Folded into slice 2 where cheap.
- **River City park pieces** (on disk): gate, fence, footbridge, playground and bandstand for the superblock parks. In slice 2.
- **The other packs of the 44-pack bundle were not on this disk** when this was written (only these five zips were in `Downloads/`). The ones to check first for the city were food and shop goods, signage and neon, rooftop and industrial greebles, interior props (kitchen, cafe, office, arcade), military or sci-fi crates and hangar props (depots, the hold's edges), and debris or ruins. David downloaded six of them on 2026-12-13: they are audited in section G.

---

## G. Six more packs (2026-12-13, #1179)

Date: 2026-12-13. Repo at `fd03eaff` (main). David downloaded six more packs of the bundle, and Tower extracted them into the git-ignored `assets/private/eh98/`. I measured every GLB in them the way section B did (see the appendix). Every number in this section is **measured** unless it says **estimate**. Sizes are width by height by depth in metres, glTF axes (y up). The packs' own `ASSETS.txt` lists sizes in Blender's order (width, depth, height), so its numbers read in a different order from these.

Slices 0 to 5 of section C have shipped (#1043 to #1046, #1051, #1052). Slices 6 to 9 were filed late, on 2026-12-13, as #1291, #1290, #1292 and #1294 (#1293). Nothing here changes them.

### G0. Read this first

**The short version.** The six packs hold 523 GLBs and 545,545 triangles. The part worth taking is small, light set dressing. **None of it replaces our buildings.** Tactical City's ten buildings are whole furnished lots of 7,380 to 55,820 triangles each, with 3.3 to 5 m floors. That is section B4's verdict on the Mega Kit's whole lots again.

**What they fill**, against the gaps section F named:

| Gap (section F, #1179) | Pack that fills it | Slice below |
|---|---|---|
| Debris that breaks, pre-fractured props | Destructible Props | N1 |
| Evacuation checkpoints | Military Checkpoint | N2, N3 |
| UN Spacy depots (#446, #1074) | Military Checkpoint, Supermarket | N4 |
| The SDF-1's own rooms (the bunker) | Utilities & Grime, Kitbash | N5 |
| Rooftop greebles | Utilities & Grime | N6 |
| Alley grime | Utilities & Grime, Tactical City | N7 |
| The hold's walls and the city-to-ship join | Kitbash, Utilities & Grime | N8 |
| Shop goods | Supermarket. #1061 already took the wall shelf and eight goods; this adds the floor fixtures | N9 |

**What stays out**, in short: every person (14 rigged figures), every zombie, the quarantine and decontamination pieces, the 8x8 APC, the fantasy props (crystals, urns, gravestone, pumpkin), the whole buildings, and the kit road tiles. G3 says why for each.

### G1. Inventory

| Pack | Folder under `assets/private/eh98/` | GLBs | Triangles | Raw GLB | Not usable |
|---|---|---|---|---|---|
| Supermarket | `LowPolySupermarket_FBX_GLB_OBJ/` | 80 | 61,125 | 8.1 MB | 6 rigged people (8,764 triangles, 4.6 MB) |
| Destructible Props | `LowPolyDestructibleProps_GLB_FBX_OBJ_BLEND/` | 54 (27 props, each intact and fractured) | 21,338 (5,674 intact, 15,664 in pieces) | 1.4 MB | |
| Utilities & Grime | `LowPolyUtilitiesGrimeKit_GLB_FBX_OBJ_BLEND/` | 111 (109 modules, 2 demo scenes) | 87,248 (modules 28,506, scenes 58,742) | 3.9 MB | The two scenes are demos made of the modules |
| Hard-Surface Kitbash | `LowPolyKitbashKit_Blender_GLB_FBX_OBJ/` | 166 (164 parts, the all-parts sheet, the example hauler) | 107,348 (parts 40,750) | 6.7 MB | The sheet and the hauler (66,598) repeat the parts |
| Zombies & Military Checkpoint | `LowPolyZombiesCheckpoint_FBX_GLB_OBJ/` | 63 (55 checkpoint models, 8 zombies) | 64,936 (checkpoint 51,732, zombies 13,204) | 8.5 MB | The 8 zombies. **Nothing zombie ships** |
| Tactical City | `LowPolyTacticalCity_Models_FBX_GLB_OBJ/` | 49 (10 buildings, 18 interior, 16 street, 5 vehicles) | 203,550 (buildings 191,538) | 13.8 MB | The README's whole-district file and demo scene are not in the extraction |

What the files hold (measured from the JSON):

- **No textures anywhere.** Flat colour materials, each pack under its own prefix: `MK_` (Supermarket, 149 materials), `DP_` (Destructible, 39), `UT_` (Utilities, 60), `KB_` (Kitbash, only 5: `KB_Base`, `KB_Dark`, `KB_Accent`, `KB_Light`, `KB_Lens`), `CK_` (Checkpoint), `TC_` (Tactical City). The names are by role, so `tools/assets/eh98.ts` takes one rule list per pack, as it does for the first four (#1043).
- **Moving parts** are separate nodes pivoted on their hinge, with the axis and travel in glTF extras: the Supermarket's doors, fridge doors and freezer lids (`{"axis": "rot_z", "open": -100}`), the Utilities cabinets, fans and valve wheels, the Checkpoint's boom gate arm and gate leaves.
- **Glass and glow**: `MK_ClearGlass` (alpha 0.22), `UT_Glass`, `UT_Grime`, `UT_RustStain`, `UT_DampStain` and `DP_Glass` are alpha-blended. `UT_LampWarm`, `UT_LedGreen`, `KB_Light`, `CK_Lamp`, `TC_Lamp` and the TC neon glow. Our bake turns every material into vertex colour and draws it opaque (section A13), so every blended material needs a rule: an opaque tint, or dropped.
- **Scale**: real size, metres, every model standing on y = 0. The Kitbash parts are hand-sized (a medium bolt 5.7 cm, a panel 1 by 1 m), so at the hold's scale they must be baked large (N8).

### G2. Mapping to our city

#### Supermarket (80)

| Models (triangles, size) | Where | What it replaces or adds |
|---|---|---|
| `checkout_counter` (424; 3.1 x 2.4 x 1.58), `self_checkout` (752), `entrance_gate` (156), `basket_stack` (700) | Shop units on the ground floor, the `shops` plan (`interior.ts:90`) | **Adds** floor fixtures. Today a shop unit has #1061's wall shelves and nothing on the floor (N9) |
| `shelf_gondola` (636; 2.46 x 1.84 x 1.0), `shelf_end_cap` (900) | MARKET shops | Adds an aisle. The empty gondola, stocked with #1061's goods by code. The stocked variants are 3,732 to 5,724 each: too heavy (N9) |
| `bakery_case` (652), `deli_counter` (228), `produce_stand` (6,360), `freezer_chest` (1,428), `fridge_glass` (4,512) | BAKERY, MARKET, NOODLES shops | Adds counters by shop kind. **`produce_stand` and `fridge_glass` must be cut down** to 1,500 or fewer (the fruit and bottles are most of it), and their glass baked opaque (N9) |
| `shelf_wall`, 8 products | Shop walls | **Already in** as the `shopgoods` kit (#1061). Not repeated |
| The other 22 products (8 to 228 each) | Shop shelves | Candidates to widen #1061's goods. Not a slice on their own |
| `shopping_cart` (684), `shopping_basket` (204), `hand_truck` (180), `cardboard_box` (60), `box_open` (84) | Pavements by shops, in the evacuation (`evacuation.ts`) | **Adds** what people dropped as they ran: today's left-behind kinds are suitcase, bag, bike, papers and sign (`evacuation.ts:55`). Rides with N3 |
| `pallet` (240), `pallet_boxes` (468), `pallet_rack` (384; 2.9 x 3.71 x 1.08), `pallet_jack` (228) | The depot bunker's room, depot aprons | Adds stores to the bunker room the toolkit rack stands in (N4, N5) |
| `vending_machine` (844; 1.0 x 1.9 x 0.85) | Pavements | Lighter than the JS one (1,563) slice 2 shipped. A swap, not a slice: note for the next props pass |
| `bike_rack` (272), `bollard` (130), `bench` (120), `parking_lamp` (126; 8 m), `cart_corral` (848) | Car parks, plazas | Minor. The bike rack suits the shotengai streets (#1058's bicycles). No slice |
| `supermarket` (4,032; 30 x 6.25 x 25.4), `mini_mart` (1,944; 12 x 5 x 10) | | **Out.** Whole lots with their own walls, 3.2 to 4.2 m ceilings. Their shopfront and awnings are reference for slice 4's shopfronts only |
| `sign_pylon` (2,000; 7 m) | | **Out.** The pack's invented "MAPLE MARKET" brand in 3D lettering. Our shop names are ours (`layout.ts:458`) |
| `parking_tile` (108; 8 x 8 m) | | **Out.** A ground tile: squares on the asphalt (#331) |
| `delivery_truck` (1,884; 7.2 m), `car_compact` (692) | | **Out.** Answer 7: every car is River City's. The truck could be a rare evacuation set piece; offered under E4, no slice |
| 6 rigged people | | **Out.** The city is evacuated (#331, `Canon.md`) |

#### Destructible Props (27 props, 54 files)

Each prop comes intact and as a `_fractured` empty holding 5 to 7 closed pieces that fit the intact shape exactly, each pivoted at its own centre. Cut faces have their own `*Inner` materials.

Our rule is that damage is drawn, not simulated (#804), so these are not rigid bodies. **The use is a bake**: at design time each prop's pieces are pushed apart and laid on the ground as one static `<prop>.broken` item, and a hit swaps the intact instance for it, as a blown car swaps for its rubble (slice 1). That is N1.

| Models (intact / fractured triangles, size) | Where | What it replaces or adds |
|---|---|---|
| `crate_small` (192 / 466), `crate_large` (192 / 626; 1 m), `crate_long` (72 / 296; olive drab, a military crate) | Evacuation heaps, depot aprons, roadworks | **Replaces** the PolyOne `boxes` kit's crate where a crate stands in the street, and gives it a broken state. Today the boxes kit does not break |
| `cardboard_box` (36 / 164), `pallet` (132 / 460) | Evacuation heaps, shop backs | Same, for the carton and the pallet |
| `concrete_barrier` (28 / 232; 2 x 0.8 x 0.6) | Roadworks, checkpoints (N2) | **Replaces** `street/jersey` (200), which is unbreakable on purpose (`breakables.ts`: "it stops, it does not topple"). It still does not topple, but a stomp or a missile leaves it in chunks |
| `cinder_block` (60 / 246), `stone_wall` (396 / 880; 2 x 1.5 m) | Building sites, low garden walls | Optional. The JS `block_wall` (216) is in already and does not break |
| `flower_pot` (300 / 1,006), `clay_pot` (304 / 686) | Shopfronts, beside doors | Optional: the JS `potted_plants` (272) have no broken state |
| `chair_wood` (132 / 306), `table_wood` (108 / 276) | Cafe terraces | Optional: `street/cafe` is one unbreakable item today |
| `column_round` (188 / 570; 2.1 m), `stone_pillar` (36 / 164) | | No place: our colonnades are the shell's |
| `glass_pane` (12 / 108), `bottle`, `jar_glass` | | **Out.** Glass breaking is ours (#363, #565). Bottles and jars are too small to see from a cockpit |
| `vase_amphora`, `urn_ornate`, `jar_lidded`, `statue_bust`, `gravestone` | | **Off-theme.** Dungeon and graveyard props. A bust has no home in a 1980s futurist city |
| `crystal_cluster`, `ice_block`, `pumpkin` | | **Off-theme**, and a glowing crystal would be confused with the protoculture pickups |

#### Utilities & Grime (109 modules, 2 scenes)

| Models (triangles, size) | Where | What it replaces or adds |
|---|---|---|
| Ducts (13 modules, 36 to 724), `roof_ventilator` (288, spinning head), `vent_louvre_large` (156), `wall_fan` (432) | Roofs, the `plant` recipe (`roofs.ts:112`) | **Replaces** some of the plant recipe's boxes with duct runs and turbine vents (N6) |
| `transformer_cabinet` (536; 1.32 x 1.56 x 0.72), `electrical_cabinet` (506), `breaker_panel` (854), `meter_box` (204), `junction_box` (144), `disconnect_switch` (136) | Roofs, building backs, the bunker room | Adds power gear: rooftop and alley (N6, N7), and the bunker's walls (N5). #670 asked for power gear on the hold's walls: N8 |
| Pipes, three sizes on a 0.25 m grid: S 0.1 m (84 to 168), M 0.2 m (108 to 376), L 0.4 m flanged (160 to 640); valves, gauge, meter, hangers, stands | Roofs, the bunker room, the hold's wall base (scaled) | Adds pipe runs. They snap together, so a run is a list of placements, no modelling (N5, N6, N8) |
| `cable_tray_200` (144), `tray_cables_200` (516), `tray_hanger` (92), `wall_lamp` (276), `warning_beacon` (136) | The bunker room, the hold's wall base | Adds the service look a room inside a warship should have (N5) |
| Cable spans 2 / 4 / 6 m with sag (200 to 392), sloped span, `power_cable_400` | Between roofs, low-rise streets | **Not now.** E7 settled poles without wires. A wire between roofs is the same question; it stays with E7 |
| Chains (1,504 and 1,984), rope span | | Out: chains are the heaviest thing in the kit for their size |
| `trash_bag_*` (160 each), `trash_bags_pile` (960), `garbage_heap` (936), `cardboard_*` (24 to 140), `cans_scatter` (184), `paper_litter` (84) | Alleys, building backs, beside bins | **Adds** alley clutter (N7) and a few to the evacuation heaps |
| `rubble_small` (300), `rubble_slab` (384, with rebar), `brick_pile` (276), `plank_pile` (96), `rebar_bundle` (336), `sand_pile` (100), `junk_pile` (468), `tyre_stack` (784) | Building rubble heaps, a building site | Candidates for section C's slice 6 (rubble gains kit debris), which is not filed. Noted there, no slice now |
| Decals: `puddle_*`, `oil_stain_*`, `crack_floor_*`, `crack_wall_*`, `grime_patch_*`, `rust_streak_*`, `damp_stain_wall` (24 to 212, flat, 3 to 6 mm off the surface) | Alleys and building backs only | **Taste-sensitive.** Our look is pastel and inked (#242); grime is a new note in it. Floor stains, cracks and puddles only, opaque, in alleys and on the bunker floor, behind a switch. No rust streaks or damp on our painted walls, which slice 4's rule keeps clear for glass and signs (N7) |
| `ac_unit` (724) | | Out: the JS unit (72) is in and falls (#1060) |
| `back_alley` (31,172), `boiler_room` (27,570) | | Reference: what the modules make together. Not loaded |

#### Hard-Surface Kitbash (164 parts)

Every part has its origin where it touches its surface and points out of it along +y, so it can be stood on any face by a normal. The parts are hand-sized: panels are 1 by 1 m and 1 to 15 cm thick, vents and fans 0.25 to 0.7 m, bolts 2 to 8 cm.

| Category (count, triangles each) | Where | Use |
|---|---|---|
| Panels (22; 24 to 704): armour plates, access panel, vented, grid, ribbed, round hatch, double door, frame | The hold's walls at street level, scaled 4 to 8 times (a 4 to 8 m plate); the bunker room's walls at 1 to 2 times | **Adds** plating detail where the pilot and a Guardian see the wall up close: the join (N8) and the bunker (N5) |
| Vents and exhausts (18; 24 to 884), radiator (220), heat sink (440) | The same, and the hold's end doors (#863) | Adds intakes and grilles at the wall base (N8) |
| Pipes and cables (16; 160 to 600), `kb_cable_tray` (160) | The same | Where the Utilities pipes are too plain |
| Greebles (27; 20 to 740), Hydraulics (14; 140 to 982) | The hold's end doors, gantries | Detail on the bulkheads' jambs and lintels (N8). Pistons by a door read as the door's machinery |
| Antennas and sensors (16; 56 to 520): dishes, mast, light bar, strobe, camera box | Rooftops of tall buildings; the depot blockhouse's roof | A dish or a mast on a tower roof; a camera over the bunker door. Minor, rides with N4 and N6 |
| Fasteners (20; 56 to 264), Mechanical (20), Trims (11) | | Too small to see at the hold's scale. Out, except `kb_ladder_rungs`, `kb_handrail` and `kb_kick_plate` in the bunker |
| `KitbashKit_AllParts`, `Example_Hauler` (25,848) | | Out: repeats; the hauler is a drone, not ours |

The kit's four Geometry Nodes tools (scatter, curve array, panel lines, cable) live in `Blender/KitbashKit.blend`. They could plate a wall at design time, but opening the file runs a downloaded .blend: only with `--disable-autoexec --factory-startup`, as `tools/assets/blender/grove.py` does. N8 places parts from code instead, so no Blender is needed.

#### Military Checkpoint (55 models)

Canon (`Canon.md`): the city was evacuated in a rush before the fight reached the hold, and nothing moves in it. A barricade the UN Spacy left at the city's sealed exits fits that story. The depots are already olive and grey under a UN-blue band (#446, #1074, `Taste.md`), and the pack's olive (`CK_Olive`, `CK_OliveDark`) matches them.

| Models (triangles, size) | Where | What it replaces or adds |
|---|---|---|
| `jersey_barrier` (88; 3 x 0.81 x 0.63), `water_barrier` (100), `concrete_block` (160), `traffic_barrel` (276), `traffic_cone` (152) | Checkpoints; roadworks | Lighter than our `street/cone` (182), `street/barrel` (454) and `street/jersey` (200). Swaps for those three, and the checkpoint's blocks (N2) |
| `boom_gate` (332; 5.1 m, arm pivoted), `guard_booth` (932; 2.4 x 2.96 x 2.48), `floodlight_tower` (556; 7 m), `sign_checkpoint` (1,496), `chainlink_gate` (2,136; two 3 m leaves), `chainlink_fence` (1,372 a 3 m panel) | In front of the sealed end doors (#863), the tunnel mouths (#671) | **Adds** evacuation checkpoints: the city's road exits closed by the UN Spacy (N2). The sign's lettering must be checked at bake; it is 3D text. If it is not a plain word like CHECKPOINT or STOP, it is re-lettered in our sign atlas |
| `t_wall` (448; 3.7 m), `hesco_wall` (1,368), `sandbag_wall` (2,376), `sandbag_corner` (1,584) | A checkpoint's flanks | T-walls in. Sandbags and hesco are heavy for their size: at most two pieces a checkpoint, or cut down |
| `container_office` (1,008; 6.4 x 4.4 x 3.1), `container_blue` / `container_red` (1,404), `generator` (1,060), `radio_mast` (780; 10 m), `tent_large` (1,220), `flag_pole` (284; 6 m) | Depot aprons (#1074) | **Adds** UN Spacy stores round the bunker's blockhouse, which stands alone on an open apron today (N4). The flag pole's cloth is olive and tan: retint it UN blue, no emblem |
| `supply_crate` (524), `supply_pallet` (396), `ammo_crate` (276), `fuel_drum` (556), `jerry_can` (128), `hazard_barrel` (384), `field_radio_table` (264), `searchlight` (232), `camp_cot` (128) | Depot aprons, the bunker room | Adds stores (N4, N5). Hazard barrels sparingly: a toxic-waste barrel reads as the outbreak theme |
| `military_truck` (2,160; 7.4 m), `utility_4x4` (1,628; 5.1 m) | Parked on depot aprons and at checkpoints, one or two | Adds parked UN Spacy vehicles, under answer 7's spirit that civilian cars are River City's. Static only: drivable cars are #810 |
| `apc_8x8` (2,644) | | **Off-theme.** A modern wheeled APC reads as a present-day army, and the UN Spacy's ground force in this game is its Destroids |
| `barbed_wire_coil` (1,506), `barbed_wire_fence`, `czech_hedgehog`, `spike_strip`, `sandbag_bunker` (4,664), `watchtower` (1,800) | | **Out.** A fortified line against something coming in: wrong for an evacuation, and close to the zombie theme |
| `quarantine_fence` (2,528), `sign_quarantine`, `sign_warning` (2,060), `decon_tent` (812) | | **Off-theme.** Quarantine and decontamination belong to the outbreak story. Nothing zombie ships |
| `barracks`, `camo_net`, `tent_small`, `portable_toilet`, `water_tank` | | Field-camp pieces with no source inside the ship. Out |
| `road_straight`, `road_checkpoint`, `ground_tile`, `helipad` (12 x 12 m) | | **Out.** Ground tiles put squares on the asphalt (#331); our helipads are the shell's |
| 8 zombies (1,558 to 1,794 each, rigged, 8 animations) | | **Out**, by the ticket: nothing zombie ships |

#### Tactical City (49)

| Models (triangles, size) | Where | What it replaces or adds |
|---|---|---|
| 10 buildings: `shops_row` (55,820; 55 x 11 x 14), `apartments` (36,416), `bus_terminal` (17,992), `city_hall` (13,896), `parking_garage` (13,194), `metro_station` (13,060; 80 m long), `construction_site` (12,180; 34 m crane), `bank` (11,320), `warehouse` (10,280), `cafe_pavilion` (7,380) | | **Out as models.** Whole lots, furnished, 3.3 to 5 m floors, 1.2 m doors, each one mesh. Our buildings are the generator's (section A2). `city_hall` is a superblock-hall candidate beside River City's `town_hall`, which is E2's question, not a new one. `construction_site` would need a new lot type (an idea card, appendix F's rule) |
| Interior (18; 12 to 1,636): `office_desk` (188), `office_chair` (104), `filing_cabinet` (12), `bookshelf` (696), `sofa` (84), `tv_unit` (48), `bed` (192), `wardrobe` (48), `kitchen` (156; 4.2 m run), `dining_set` (376), `plant` (100) | Homes and offices | **Very light**: a furnished room for a few hundred triangles, where the LAYERLAB office pack spends up to 63,000 a floor. Section C slice 7's home furniture could take these as well as the Mega Kit's. No slice now: slice 7 is not filed, and E3 keeps the LAYERLAB pack for offices |
| `coffee_bar` (196), `cafe_table` (244), `barber_chair` (112), `shop_counter` (48), `shop_shelf` (1,188), `drinks_fridge` (1,636), `waiting_bench` (48) | Shop units by kind | Rides with N9: the CAFE, BARBER and generic counters the Supermarket pack does not have |
| `dumpster` (104; 2.1 x 1.38 x 1.5) | Alleys, building backs | **Adds** what no kit of ours has (N7) |
| `news_kiosk` (332; 2.7 x 2.83 x 2.45), `market_stall` (592) | Tram stations, shotengai streets | Cheap, new; for the next street-props pass. No slice |
| `traffic_light` (76), `street_lamp` (112), `stop_sign` (288), `bus_stop` (200), `trash_bin` (72), `park_bench` (108), `crate` (36), `crate_stack` (72), `container` (12), `jersey_barrier` (60), `tree` (80), `tree_planter` (104) | | Slice 2 already chose these props from the first three packs. The TC traffic light is lighter than the one it took (276) but plainer. No change |
| `boundary_wall_24m` (72) | | Out: its murals are another city's |
| `car_hatch`, `car_sedan`, `car_suv`, `car_pickup` (492 to 524), `city_bus` (2,216; 12.2 m) | | **Out** by answer 7. The bus is lighter than the Mega Kit bus offered in E4 (8,000 to 10,000); if David ever wants an abandoned bus in the evacuation, this is the one |

### G3. Excluded, and why

| Excluded | Why |
|---|---|
| Every person: the Supermarket's 6 shoppers and staff, the 8 zombies | The city is evacuated, no civilians (#331, `Canon.md`). The ticket: nothing zombie ships |
| Quarantine fence and sign, warning sign, decon tent, hazmat anything | The outbreak story, not ours |
| Barbed wire, hedgehogs, spike strips, sandbag bunker, watchtower | A defended line facing out reads as a war zone or a quarantine; the evacuation is people leaving |
| `apc_8x8` | A present-day army vehicle; the UN Spacy fights with Destroids |
| Dungeon and fantasy props (amphora, urn, bust, gravestone, crystal, pumpkin, ice) | No place in a 1980s futurist city; a crystal reads as a pickup |
| Whole buildings (Tactical City 10, Supermarket 2) | Wrong storey and lot size; our generator owns buildings (section B4, E1) |
| Ground and road tiles (Checkpoint 4, Supermarket parking tile) | Squares on the asphalt (#331) |
| Branded signs (MAPLE MARKET pylon, Tactical City's shop and bank signs, murals, flags) | Our shop names are ours; invented brands from another city do not belong |
| Cars and trucks (Supermarket 2, Tactical City 5) | Answer 7: all civilian cars from River City |
| Cable spans between buildings | E7 settled poles without wires |
| Alpha-blended grime on painted walls | Covers the facade the glass table owns (slice 4's rule) and fights the pastel, inked look (#242) |

### G4. Licence

I read the licence text in each pack's `README.txt`. All six say the same in substance:

> Royalty-free for commercial and non-commercial projects, including games you sell. You may modify the models. You may not resell or redistribute the assets themselves, as-is or repacked, as an asset pack.

(Supermarket and Checkpoint say "the models themselves", the other four "the assets themselves"; Kitbash adds "and the tools".) Tactical City adds: "All names, brands and flags are made up." No pack asks for attribution. Each README says the models were made by Python scripts written with AI assistance, and that no image or 3D generator was used.

That matches the first four packs, so section E9's call holds: **raw files stay under `assets/private/eh98/`, only baked kits are committed, and each kit is `private: true` and sealed**, as every EH98 cut already is (`tools/assets/kits.ts`, `EH98_LICENCE`). Each new pack needs an `Eh98Pack` entry, a folder in `EH98_PACKS` and a rule list in `tools/assets/eh98.ts`, so the tracked-file test in `tools/assets/kit.test.ts` covers its folder. A credit line goes in `CREDITS.md`.

### G5. Slices

Every slice follows section C's rules: a switch (an Options > Experimental entry, first option the new look, plus a URL word), its own seeded stream, the licence rules above, a seeded sample test and a sweep, accepted visual baselines, and a `Taste.md` line for each guess. All of them read `assets/private/eh98/`, so **each is machine-only**: a cloud builder cannot bake them.

**Budgets.** Slices 1 to 5 have shipped since section D was written, so the headroom is not D's. Each slice that adds to the street measures the worst frame first (`npm run perf:city`, the kit budget test in `tools/assets/kit.test.ts`) and fits under the line it finds. The caps below are **estimates** from the measured triangle counts.

| Slice | Packs | What | Cap (estimate) | Ticket |
|---|---|---|---|---|
| N1 | Destructible | Crates, cartons, pallets and the concrete barrier get a drawn broken state, baked from the fractured pieces | Intact props at or under today's; broken items at or under 2.5 times their intact item | #1210 |
| N2 | Checkpoint | UN Spacy checkpoints in front of the sealed end doors and the tunnel mouths | 6,000 triangles a checkpoint; at most 2 in reach | #1211 |
| N3 | Supermarket | Shopping carts, baskets, hand trucks and boxes join what the evacuation left on the pavements | 700 triangles a thing; the evacuation's existing caps on count | #1212 |
| N4 | Checkpoint, Supermarket, Kitbash | UN Spacy stores round each depot's blockhouse | 8,000 triangles an apron; at most 2 aprons in reach | #1213 |
| N5 | Utilities, Kitbash, Checkpoint | The bunker room dressed as a room inside a warship | 10,000 triangles a room, indoor only | #1214 |
| N6 | Utilities, Kitbash | Rooftop plant from kit ducts, turbine vents, cabinets and pipe runs | Inside the roof recipes' share; must not raise the worst frame by more than 8,000 | #1215 |
| N7 | Utilities, Tactical City | Alleys and building backs: dumpsters, bags, meters, flat stains | 8,000 in the worst frame | #1216 |
| N8 | Kitbash, Utilities | The hold's wall base and the end doors in plated, vented, piped detail | 10,000 desktop, 5,000 low power, in the hold mesh (no new draw call) | #1217 |
| N9 | Supermarket, Tactical City | Shop floor fixtures by shop kind | Inside today's furnished-floor line (`FLOOR_TRIANGLES`, 63,000) | #1218 |

**Not slices**, noted for later passes: the rubble pieces (section C slice 6, unfiled), Tactical City's home furniture (slice 7, unfiled), the news kiosk, market stall and lighter vending machine (the next street-props pass), the delivery truck and city bus (E4), and the Kitbash antennas on tower roofs (folded into N6). Kitbash's panels and greebles would also serve the SDF-1's outer hull in the space biome: that is #1023's audit, not this one.

---

## Appendix: how to reproduce the numbers

- Shell and kit triangles: a script over `macrossCity(seed)`, `buildCity(shellLayout(layout), { lowPower, ruins: true })`, `triangleCounts`, `dressCity` and `trianglesFrom` with a 60 to 100 m grid of eyes at y = 2. Seeds 3, 7, 29 and 42.
- The line: `cityLine(false)` and `cityLine(true)` from `src/core/city/fxBudget.ts`.
- GLB inventory: the JSON chunk of each `.glb` read with Python run with `-I` (node names, primitive counts, triangles from index accessors, material names and colours, bounds from accessor min and max). No file was copied out of `assets/private/`.
- Section G: the same method, extended to walk the node tree, so a bound is the accessor's min and max through every parent transform, and a file's triangles are the sum over every node that draws a mesh. The script lived in the session's scratch area, outside the repo, and read only the JSON chunk; no file was opened in Blender.
- Facade cell counts by reach: every part face cut into 4 by 4 m cells, counted within a radius of the eye. Seed 3, worst of a 100 m grid: 1,715 cells at 60 m; 3,281 at 90 m; 6,098 at 120 m; 10,152 at 150 m. Halve for faces turned away.
