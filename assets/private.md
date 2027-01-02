# assets/private/ — sources that are never committed

The repo is public. Seven of Macross City's prop packs (#318) are under the
**Sketchfab Standard** licence, which allows their use in the game but not
redistribution of the raw files. So their sources live in `assets/private/`,
which `.gitignore` keeps out of git, and only the baked kits the game serves
(`public/assets/kits/<kit>/scene.glb`) are committed.

**Backup (#812):** a private backup repo holds a copy of these sources: the
original downloads, `assets/models/`, `assets/private/` and the CGTrader
SDF-1, with a manifest of sizes and SHA-256 hashes. Checked from a fresh clone
on 2026-12-11. Many of the folders below are not on David's disk; for those,
the backup's copy of the original download zip is the source.

| Kit | Folder | Download (Sketchfab, glTF) |
|---|---|---|
| `lights` | `assets/private/3d_traffic_lights_low_poy/` | https://sketchfab.com/3d-models/3d-traffic-lights-low-poy-2efcb7a9c75d412da86ac2ae5ae24acc |
| `street` | `assets/private/free_lowpoly_city_props_pack__by_maha/` | https://sketchfab.com/3d-models/free-lowpoly-city-props-pack-by-maha-c81469186c6f442e88dc8a29fedcd082 |
| `vending` | `assets/private/pixel_vendine_machine/` | https://sketchfab.com/3d-models/pixel-vendine-machine-d0f82d3f6839481d8808df3426441f9b |

## The office pack (#317)

| Kit | Folder | Source |
|---|---|---|
| `office` | `assets/private/office_interiors/` | "3D Props - Office Interiors" by LAYERLAB, Unity Asset Store: https://assetstore.unity.com/packages/3d/props/interior/3d-props-office-interiors-99853 |

Under the **Standard Unity Asset Store EULA**: use inside a built product, no
redistribution of the assets themselves. David exported every prefab to glb
with UnityGLTF, keeping the pack's folders (`Ceiling/`, `Floor/`, `Group/`,
`Prop/`, `Wall/`); his copy is in `assets/models/Office/`, also git-ignored.
To re-bake, copy those five folders into `assets/private/office_interiors/`
(the pack has no licence file: its credit is written from
`tools/assets/kits.ts`), then follow the steps below.

**Committed: the baked kit, never the pack.** David, 2026-12-09, #317: option
A. The game-ready `public/assets/kits/office/` (props cut out and re-encoded,
the walls cut to the storey, the palette nudged) is committed like the
Sketchfab kits; the raw glb files never are. `tools/assets/kit.test.ts` fails
if any file of the pack is ever tracked. If the baked kit is ever missing (a
build that drops it), the game furnishes its buildings as before, with no error
(`src/render/city/officeView.ts`).

## The pickups (#539)

Five **CC-BY-4.0** Sketchfab downloads (credited in `CREDITS.md`). Their
licence would allow committing them, but their textures run to about 50 MB,
so they are kept here like the Standard packs, and only the baked kits are
committed. David's zips are in his `Downloads/`; unzip each into its own
folder.

| Kit | Folder | Zip | Source |
|---|---|---|---|
| `tape` | `assets/private/minmei_disc/` | `minmei_disc.zip` | https://sketchfab.com/3d-models/holotape-b5523bc9213046909cd74aca815c81ca |
| `boombox` | `assets/private/boombox/` | `boombox.zip` | https://sketchfab.com/3d-models/boombox-8e5851d632404fd8be3ca626fde6882e |
| `fuel` (no longer baked: fuel cut, #1135) | `assets/private/fuel_tank/` | `fuel_tank.zip` | https://sketchfab.com/3d-models/ammo-box-7475f0e755674ae8b00c1c741709952f |
| `missiles` | `assets/private/missile_box_small/` | `missile_box_small.zip` | https://sketchfab.com/3d-models/ammo-box-b7035dba631945cdb17cc14e0176119c |
| `dumbfire` | `assets/private/missile_box_large/` | `missile_box_large.zip` | https://sketchfab.com/3d-models/sci-fi-ammo-box-amw-019-f3e716a683374467a8fa520c39a0d75f |

The tape's label is lettered by the bake (`tools/assets/tape.ts`, through
sharp's SVG renderer), so a re-bake on a machine with other fonts can differ
by a few texels.

## The repair kit (#756)

| Kit | Folder | Source |
|---|---|---|
| `repairkit` | `assets/private/repair_kit/repair_kit.glb` | "Toolbox Photoscan LOWPOLY" by sixonetwo, `repair_kit.glb` in David's `Downloads/`: https://www.fab.com/listings/7d2a83fa-17c9-4be1-bc3f-578d0c4549c8 |

**CC-BY-4.0** per David (#758; the public listing shows no licence), credited
in `CREDITS.md`. Kept here like the pickups: only the baked kit is committed.
Its credit is written from `tools/assets/kits.ts`, as the download has no
licence file.

## The targeting beacon and the Destroid (#927)

Two **CC-BY-4.0** Sketchfab downloads supplied by David (credited in
`CREDITS.md`), kept here like the pickups: only the baked kits are committed.

| Kit | Folder | Zip | Source |
|---|---|---|---|
| `beacon` | `assets/private/beacon/` | `beacon.zip` | https://sketchfab.com/3d-models/antenna-scifi-5d0a7b65df7a428fbbef9bda02b9c8ef |
| `destroid` | `assets/private/destroid/` | `destroid.zip` | https://sketchfab.com/3d-models/sd-macross-monster-destroid-d27a4f327c04436ca8412030c7ead69e |

## Miriya's Queadluun-Rau, the final boss (#1289)

CC-BY-4.0, so its licence would allow the source in git; it is kept here
like the Destroid, by the same artist, and only the baked kit ships. The glb
carries its credit in `asset.extras` only (no `license.txt`), so the kit's
config writes it out (`MIRIYA_CREDIT` in `tools/assets/kits.ts`).

| Kit | Folder | Download (Sketchfab, glb) |
|---|---|---|
| `queadluun` | `assets/private/queadluun_miriya/queadluun-rau_miriya.glb` | David's `Downloads/queadluun-rau_miriya.glb` (copied, never moved): https://sketchfab.com/3d-models/sd-macross-queadluun-rau-miriya-c45e5442673140cc828e38f1fed5ba2b |

To re-bake: `npx tsx tools/assets/bake-one-kit.ts queadluun`. Any task that
re-bakes or edits her model is Tower's, not a builder's (#1289).

## The Torrak siege walker (#1836)

"Orange Mecha" by Real2Render, free on Fab and marked AI-generated. The listing
states no licence ("-"), so it is kept here as a Fab Standard asset would need
(card #1833): only the baked kit ships, credited in `CREDITS.md`, its
`license.txt` written from `TORRAK_CREDIT` in `tools/assets/kits.ts`.

| Kit | Folder | Download (Fab, fbx) |
|---|---|---|
| `torrak` | `assets/private/orange_mecha/` (`source/Test_Mecha.fbx`, `textures/*.png`) | David's `Downloads/mecha.zip` (copied, never moved): https://www.fab.com/listings/9f29b536-1518-4128-bf3d-a198233254b9 |

To re-bake: unzip a copy of `mecha.zip` into the folder (Python `zipfile`, run
with `-I`), then cut it down in Blender, never running the file's own scripts:
`blender --background --disable-autoexec --factory-startup --python tools/assets/blender/torrak.py -- assets/private/orange_mecha assets/private/orange_mecha/torrak.glb`,
then `npx tsx tools/assets/bake-one-kit.ts torrak`.

## The Cyclone and its rider (#3068)

**CC-BY-4.0** (danyelon, Superhive; credited in `CREDITS.md`). The download is
big (over 500 MB unpacked), so it stays here and in the backup; the slimmed-down
`assets/source/cyclone/cyclone.glb` and `assets/source/cyclone-rider/rider.glb`
are committed and are what `npm run assets` bakes.

| Models | Folder | Zip | Source |
|---|---|---|---|
| `cyclone`, `cyclone-rider` | `assets/private/cyclone_vr052/` | `Robotech Veritech Cyclone VR-052 PBR.zip` | https://superhivemarket.com/products/robotech-veritech-cyclone-vr-052-battler--real-time-3d-model |

To make the two GLBs again:

1. Unzip a copy into the folder (Python `zipfile`, run with `-I`).
2. Copy `Anim/transform.fbx` and its textures into an empty folder and convert
   it with FBX2glTF (npm `fbx2gltf@0.9.7-p1`):
   `FBX2glTF --binary --long-indices auto --compute-normals never --input transform.fbx --output anim`.
   Blender's own FBX importers crash on it or lose the rider's scale.
3. With Blender 5.3, never running a file's own scripts:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/cyclone.py -- <anim.glb> <textures folder> <out folder>`,
   then copy `cyclone.glb` and `rider.glb` into their source folders. The bike's
   smooth paint is the full model's own, carried over to the slim one (#2910).
4. `npx tsx tools/pilot/cvr3.ts`, which makes the Earth pilot on foot before #3401
   (`assets/source/pilot-cvr3/pilot.glb`, #2911) from `rider.glb`, not the download,
   and `npx tsx tools/pilot/suit.ts` (below), which takes the rider's joints and clip.
5. `npm run assets`, then `npm run assets:verify`.

## The Earth pilot's body (#3401)

**CC-BY** by David's word, "the usual cc with attribution" (EricBlend, Cults3D;
credited in `CREDITS.md`): the zip has no licence text, and neither the version
nor the page has been checked. The raw STL and 3MF stay here; only the
slimmed-down GLBs are committed.

| Models | Folder | Zip | Source |
|---|---|---|---|
| `earth-pilot`, `earth-rider` | `assets/private/ericblend-cvr3/` | `scotte-bernard-robotech20260331-1-j6za1i.zip` (16,911,330 bytes, SHA-256 `b06149b9cf93b938274c38d431969e251eb225ce9722e099ea32f0b6d044350f`) | https://cults3d.com (the maker's page is not known) |

It holds an STL and the same mesh as a 3MF, `SCOTT VERSIÓN 01 COLORES.3mf`, with
the maker's colours on its triangles, which is the one used. To make the GLBs again:

1. Unzip a copy into the folder (Python `zipfile`, run with `-I`).
2. With Blender 5.3 (about three minutes; `draft` under one):
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/earth_pilot.py -- <the .3mf> <out folder>`,
   then copy `suit.glb` into `assets/source/earth-pilot/`.
3. `npx tsx tools/pilot/suit.ts`, then
   `npx tsx tools/assets/bake-one-model.ts earth-pilot` and `earth-rider`.

## The Invid Scout (#3119)

**CC-BY-4.0** (jaimezegpi, Thingiverse; credited in `CREDITS.md`). The download
is one 73 MB STL, so it stays here; the slimmed-down
`assets/source/invid-scout/scout.glb` is committed and is what `npm run assets`
bakes.

| Model | Folder | File | Source |
|---|---|---|---|
| `invid-scout` | `assets/private/invid_scout/` | `invid-print-parts-v2.stl` | https://www.thingiverse.com/thing:6605113 |

To make the GLB again:

1. Copy the STL into the folder.
2. With Blender 5.3:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/invid_scout.py -- <invid-print-parts-v2.stl> <out folder>`
   (about a minute), then copy `scout.glb` into its source folder.
3. If its width changed, the script prints it: put it in `tools/assets/config.ts`.
4. `npm run assets`, then `npm run assets:verify`.

## The Invid Shock Trooper (#4289)

Its body is IronBob's (**CC-BY**, Cults), its two shoulder guns
BrunoJavierLorenzaLE3's (**MIT**, Cults); both are credited in `CREDITS.md`. The
downloads are a rigged Blender file and 15 STLs, about 3 million triangles, so they stay here;
the slimmed-down `assets/source/invid-shock-trooper/trooper.glb` is committed and
is what `npm run assets` bakes.

| Model | Folder | Files | Source |
|---|---|---|---|
| its body | `assets/private/invid_shock_trooper/raw/` | `InvidTrooper2STL_Rigged1.blend` | https://cults3d.com/:583490 |
| its guns | the same | the maker's 15 `.stl` files, as named (only the gun and its mount are read) | https://cults3d.com (the maker's page is not known) |

To make the GLB again:

1. Copy the Blender file and the STLs into the folder, all in one place, names unchanged.
2. With Blender 5.3:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/shock_trooper.py -- assets/private/invid_shock_trooper/raw/InvidTrooper2STL_Rigged1.blend assets/private/invid_shock_trooper/raw <out folder>`
   (about a minute; a last word `draft` paints a quarter as much), then copy
   `trooper.glb` into its source folder.
3. `npx tsx tools/assets/bake-one-model.ts invid-shock-trooper` bakes it alone in
   seconds, for any model; `npm run assets` bakes everything. Then
   `npm run assets:verify`.

`tools/assets/blender/printed.py` holds what any print needs to become a game
model: reading and turning its parts, slimming, cutting pieces free, joints,
paint and the GLB.

## The Invid Enforcer (#3247)

**MIT** (BrunoJavierLorenzaLE3, Cults; credited in `CREDITS.md`, with the licence
text). The download is a zip of 16 STLs, so it stays here; the slimmed-down
`assets/source/invid-enforcer/enforcer.glb` is committed and is what
`npm run assets` bakes. "INVID ENFORCER FINAL.stl" is a different machine, the Soldier below (#3255).

| Model | Folder | Zip | Source |
|---|---|---|---|
| `invid-enforcer` | `assets/private/invid_enforcer/raw/` | `invid-enforcer-articulated-robotech20240122-512580-c8tr68.zip`, all 16 `.stl` files, as named | https://cults3d.com (the maker's page is not known) |

To make the GLB again, as the Shock Trooper's above with
`tools/assets/blender/enforcer.py`, `assets/private/invid_enforcer/raw` and
`enforcer.glb` (about two minutes; `draft` under one), then
`npx tsx tools/assets/bake-one-model.ts invid-enforcer`.

## The Royal Command Battloid (#3427)

**Used with the maker's permission** (ComunidadMacrossRT, Sketchfab), given to David
for this game, with credit (`CREDITS.md`). It is not an open licence, so the download
is never committed or shared; the changed
`assets/source/royal-command-battloid/battloid.glb` is committed and is what
`npm run assets` bakes.

| Model | Folder | Zip | Source |
|---|---|---|---|
| `royal-command-battloid` | `assets/private/royal_command_battloid/raw/` | `Royal Invid Commander (Sera).zip`, unzipped as it is | https://sketchfab.com/3d-models/royal-invid-commander-sera-9d4a5363e8e245b3a6e578bb667600ea |

To make the GLB again, as the Shock Trooper's above with
`tools/assets/blender/royal_command_battloid.py`,
`assets/private/royal_command_battloid/raw` and `battloid.glb` (about three
minutes; `draft` is quicker), then
`npx tsx tools/assets/bake-one-model.ts royal-command-battloid`.

## The Invid Soldier (#3255)

**MIT** (BrunoJavierLorenzaLE3, Cults; credited in `CREDITS.md`, with the licence
text). Its file name says Enforcer, but it is the Soldier. One STL of 494 MB,
written as text, so it stays here; the slimmed-down
`assets/source/invid-soldier/soldier.glb` is committed and is what
`npm run assets` bakes.

| Model | Folder | File | Source |
|---|---|---|---|
| `invid-soldier` | `assets/private/invid_soldier/raw/` | `INVID ENFORCER FINAL.stl` | https://cults3d.com (the maker's page is not known) |

To make the GLB again, as the rider's below with
`tools/assets/blender/invid_soldier.py`, the STL and `soldier.glb` (about a
minute and a half; `draft` about one), then
`npx tsx tools/assets/bake-one-model.ts invid-soldier`.

## The other rider in Cyclone armour (#3248)

**CC-BY-NC-SA-4.0** (DREAMTOYS, Cults; credited in `CREDITS.md`): never for
money, and changed copies keep the licence. The download is one big STL, so it
stays here; the slimmed-down `assets/source/armoured-rider/rider.glb` is
committed and is what `npm run assets` bakes. None of it goes into danyelon's
Cyclone or rider, which are CC-BY.

| Model | Folder | File | Source |
|---|---|---|---|
| `armoured-rider` | `assets/private/cyclone_rider_cartoon/raw/` | `Cyclone Mospeada Robotech cartoon.stl` | https://cults3d.com (the maker's page is not known) |

To make the GLB again:

1. Copy the STL into the folder.
2. With Blender 5.3:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/armoured_rider.py -- <the STL> <out folder>`
   (about two and a half minutes; `draft` after it, one), then copy `rider.glb`
   into its source folder.
3. `npx tsx tools/assets/bake-one-model.ts armoured-rider`, then
   `npm run assets:verify`.

## Rook's Cyclone armour (#3249)

**CC-BY-NC-SA-4.0** (DREAMTOYS, Cults; credited in `CREDITS.md`), on the same
terms as the other rider's above, and kept the same way: only the slimmed-down
`assets/source/rook-cyclone/rook.glb` is committed.

| Model | Folder | File | Source |
|---|---|---|---|
| `rook-cyclone` | `assets/private/rook_cyclone/raw/` | `Rook.stl` | https://cults3d.com (the maker's page is not known) |

To make the GLB again, as the other rider's with
`tools/assets/blender/rook_cyclone.py` and `rook.glb` (about three minutes;
`draft` a little over one), then
`npx tsx tools/assets/bake-one-model.ts rook-cyclone`.

## Rand's Cyclone armour (#3250)

**CC-BY-NC-SA-4.0** (DREAMTOYS, Cults; credited in `CREDITS.md`), on the same
terms as the other two riders' above, and kept the same way: only the
slimmed-down `assets/source/rand-cyclone/rand.glb` is committed.

| Model | Folder | File | Source |
|---|---|---|---|
| `rand-cyclone` | `assets/private/rand_cyclone/raw/` | `Rand.stl` | https://cults3d.com (the maker's page is not known) |

To make the GLB again, as the other riders' with
`tools/assets/blender/rand_cyclone.py` and `rand.glb` (several minutes; `draft`
under two), then
`npx tsx tools/assets/bake-one-model.ts rand-cyclone`.

## The Alpha Fighter (#3251)

**MIT** (Nico_3D, Cults; credited in `CREDITS.md`, with the licence text). The
download is three STLs of 4.4 MB, one aircraft with three heads, so they stay here;
the slimmed-down `assets/source/alpha-fighter/alpha.glb` is committed and is what
`npm run assets` bakes.

| Model | Folder | Files | Source |
|---|---|---|---|
| `alpha-fighter` | `assets/private/alpha_fighter/raw/` | `LEGIOSS-AFC-01Z - ZETA.stl`, `… 01H - ETA.stl`, `… 01I - IOTA.stl`, as named | https://cults3d.com (the maker's page is not known) |

To make the GLB again:

1. Copy the three STLs into the folder, names unchanged.
2. With Blender 5.3:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/alpha_fighter.py -- assets/private/alpha_fighter/raw <out folder>`
   (under a minute; `draft` after it, half that).
3. Give it its landing gear (#4336), a few seconds, from and to another folder:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/fighter_gear.py -- alpha <out folder>/alpha.glb assets/source/alpha-fighter/alpha.glb`.
   It needs only the GLB, so gear changes need no print; it refuses a file it has already been through.
4. `npx tsx tools/assets/bake-one-model.ts alpha-fighter`, then
   `npm run assets:verify`.

## The Alpha Fighter in three forms (#4361)

**CC BY-SA** (made from VertexNebula's Battloid, Cults, and Nico_3D's MIT fighter above;
both credited in `CREDITS.md`). The Battloid is one STL of 5.6 MB, which the game never
needs, so it stays here; `assets/source/alpha-veritech/alpha.glb` is committed and is what
`npm run assets` bakes.

| Model | Folder | File | Source |
|---|---|---|---|
| `alpha-veritech` | `assets/private/alpha_battloid/raw/` | `alpha_battloid.stl`, sha256 `574cb6263b4b49311ad644c11eee8a4e9905dc8acb0c5d650909b0749528de00` | https://cults3d.com (the maker's page is not known) |

To make the GLB again:

1. Copy the STL into the folder, and pull the fighter: `git lfs pull --include="assets/source/alpha-fighter/**"`.
2. With Blender 5.3, about a minute (`draft` after it, half that):
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/alpha_veritech.py -- assets/source/alpha-fighter/alpha.glb assets/private/alpha_battloid/raw/alpha_battloid.stl <out folder>`
3. Copy `<out folder>/alpha.glb` to `assets/source/alpha-veritech/`, then
   `npx tsx tools/assets/bake-one-model.ts alpha-veritech` and `npm run assets:verify`.

Where each joint folds to is in the script and in `src/render/city/alphaForms.ts`, and must
be the same in both (`alphaForms.test.ts` holds the fighter to David's).

## The Beta Fighter (#3252)

**CC-BY-4.0** (BrunoJavierLorenzaLE3, Cults; credited in `CREDITS.md`). The
download is two STLs, 4.7 and 1.5 MB, which the game never needs, so they stay here;
the slimmed-down `assets/source/beta-fighter/beta.glb` is committed and is what
`npm run assets` bakes. Only the first, wheels down, is used. The other
(`GUERRERO BETAFINALV2_fixed.stl`, wheels away, as it flies) is not copied in yet.

| Model | Folder | File | Source |
|---|---|---|---|
| `beta-fighter` | `assets/private/beta_fighter/` | `GUERRERO BETAFINAL_fixed.stl` | https://cults3d.com (the maker's page is not known) |

To make the GLB again:

1. Copy the STL into the folder.
2. With Blender 5.3:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/beta_fighter.py -- <the STL> <out folder>`
   (about a minute; `draft` after it, a third of that).
3. Give it its landing gear (#4336), a few seconds, from and to another folder:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/fighter_gear.py -- beta <out folder>/beta.glb assets/source/beta-fighter/beta.glb`.
   It needs only the GLB, so gear changes need no print; it refuses a file it has already been through.
4. `npx tsx tools/assets/bake-one-model.ts beta-fighter`, then
   `npm run assets:verify`.

## The Gallant H-90 (#3245)

**CC-BY-4.0** (BrunoJavierLorenzaLE3, Cults; credited in `CREDITS.md`). The
download is one 2 MB STL, which the game never needs, so it stays here; the
slimmed-down `assets/source/gallant/gallant.glb` is committed and is what
`npm run assets` bakes.

| Model | Folder | File | Source |
|---|---|---|---|
| `gallant` | `assets/private/gallant_h90/raw/` | `MARS GALLANT H90 2.stl` | https://cults3d.com (the maker's page is not known) |

To make the GLB again:

1. Copy the STL into the folder.
2. With Blender 5.3:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/gallant.py -- <the STL> <out folder>`
   (under a minute), then copy `gallant.glb` into its source folder.
3. It prints where the muzzle is: `GALLANT_MUZZLE` in
   `src/render/city/blasterModel.ts`, which `blasterModel.test.ts` holds to the file.
4. `npx tsx tools/assets/bake-one-model.ts gallant`, then `npm run assets:verify`.

## The protoculture canister (#3244)

**CC-BY-4.0** (BrunoJavierLorenzaLE3, Cults; credited in `CREDITS.md`). The
download is one 15 MB STL of a four-canister carrying pack (~299,000 triangles),
which the game never needs, so the raw pack stays whole here; the slimmed-down
single drum `assets/source/canister/canister.glb` is committed and is what
`npm run assets` bakes.

| Model | Folder | File | Source |
|---|---|---|---|
| `canister` | `assets/private/canister/` | `Protoculture battery.stl` | https://cults3d.com (the maker's page is not known) |

To make the GLB again:

1. Copy the STL into the folder (keep it whole).
2. Run `npx tsx tools/assets/canister.ts "assets/private/canister/Protoculture battery.stl" assets/source/canister` (under a second).
3. `npx tsx tools/assets/bake-one-model.ts canister`, then `npm run assets:verify`.

## Lunk's truck (#3151)

**CC-BY-SA-4.0** (RGriffin65, Thingiverse; credited in `CREDITS.md`), so the
finished truck is shared under the same licence and never sealed. The print file
is 33 MB, so it stays here; the slimmed-down `assets/source/lunk-truck/truck.glb`
is committed and is what `npm run assets` bakes.

| Model | Folder | Zip | Source |
|---|---|---|---|
| `lunk-truck` | `assets/private/att30/` | `ATT-30 Scout Utility - 7367520.zip`, only `files/ATT-30_Truck.stl` and `LICENSE.txt` | https://www.thingiverse.com/thing:7367520 |

To make the GLB again:

1. Unzip those two files into the folder (Python `zipfile`, run with `-I`).
2. With Blender 5.3:
   `blender --background --disable-autoexec --factory-startup --python tools/assets/blender/lunk_truck.py -- <ATT-30_Truck.stl> <out folder>`
   (about half a minute), then copy `truck.glb` into its source folder.
3. It prints where the tailgate's hinge is and the truck's size: `TRUCK` in
   `src/core/earth/trucks.ts` is the same size, and `src/render/city/truckView.test.ts` holds the two together.
4. `npm run assets`, then `npm run assets:verify`.

## The CGTrader SDF-1 (#280): sealed, never readable

| Model | Folder | Source |
|---|---|---|
| `sdf1b` | `assets/private/sdf1_cgtrader/` | "Macross SDF-1 Low-poly", bought by David on CGTrader (#230): https://www.cgtrader.com/3d-models/space/spaceship/macross-sdf-1 |

Under CGTrader's **Royalty Free** licence (terms 21A.2-21A.3, 21A.6): inside a
game only "in a proprietary format", with reasonable measures (encryption, the
terms' own example) against a player extracting it; never redistributed. David
chose that route on #492. So unlike the kits, not even a baked glTF is
committed: `npm run assets` imports the FBX losslessly into
`assets/private/sdf1_cgtrader/lossless.glb` (FBX2glTF, fetched once into
`assets/private/.tools/`), bakes a runtime model from it and seals it
(`tools/assets/sealed.ts`, `src/core/sealed.ts`) into
`public/assets/sealed/sdf1b/model.bin`, recorded in
`public/assets/sealed/sealed.json`. Only those two files are committed.

The bake poses it (#281): attack mode from its own clip, the carriers swung
level ahead, canon size, its left deck on today's, flattened and joined by
material (`pose` in `tools/assets/sealed.ts`, `tools/assets/sealedPose.ts`).
A re-bake also writes the pose's collision boxes into `sealed.json`; copy them
into `src/core/collision/sdf1b.ts` (`tools/assets/sdf1b-pose.test.ts` fails
until they match).
Then run `npx tsx tools/assets/hullFit.ts`, which makes the hull craft collide with
(`src/core/collision/sdf1bHull.ts`) from the baked model; `tools/assets/hullFit.test.ts`
measures the two against each other (#2878).

To re-bake: copy David's purchase (`assets/source/sdf1_b/` in his main
checkout: `SDF-1 fbx/`, `SDF-1 obj/`, `maps/`) into
`assets/private/sdf1_cgtrader/`, keeping its folders, then follow the steps
below. Without the source, `npm run assets` keeps the committed blob only if
its size and hash match `sealed.json`, and `assets:verify` checks the same and
fails on any readable glTF in `public/assets/sealed/`.

## The Lux trees (#632): a sealed kit

| Kit | Folder | Source |
|---|---|---|
| `grove` | `assets/private/lux_vegetation/` | LUX ART STUDIOS' "Vegetation Stylized Kit", supplied by David as `source.zip` (`Trees.blend`) and `vegetationstylizedkit.zip` (Unreal assets and `LUX ART STUDIOS - ASSET LICENSE AGREEMENT.txt`) in his `Downloads/`. Listing most likely https://www.fab.com/listings/52498d47-a865-4e7e-a7ec-6a3fcbe9e5f3 (unconfirmed) |

Under the pack's own licence: visible credit to "LUX ART STUDIOS" (`CREDITS.md`),
no redistribution, and no form "that allows third parties to extract or download
them separately", which holds for modified versions too. David chose sealing on
#662 (A). So it is a kit like the others in `tools/assets/kits.ts`, but `sealed`:
`npm run assets` bakes its items and seals the result into
`public/assets/sealed/grove/model.bin` (listed in `sealed.json`, opened in memory
by `src/render/city/kitView.ts`); `public/assets/kits/grove/` holds only its credit.
No glb of it is ever written to `public/`.

The pack's textures are Unreal `.uasset` files, Oodle-compressed, and are not
used: the leaves are cut out by the game's own mask (`tools/assets/leafMask.ts`)
and coloured per tree in `tools/assets/blender/grove.py`.

To re-bake:

1. `unzip -j Downloads/source.zip '*Trees.blend' -d assets/private/lux_vegetation/`,
   and copy the licence file from the other zip beside it as `license.txt`.
2. Export the kit's source with Blender 4.2, never running the file's own scripts:
   `blender --background --disable-autoexec --factory-startup assets/private/lux_vegetation/Trees.blend --python tools/assets/blender/grove.py -- assets/private/lux_vegetation/grove.glb`.
   It cuts each tree to the old trees' cost (740, 128 and 24 triangles) and fails if one is over.
3. `npm run assets`, then copy the new blob size into `SEALED_BYTES`
   (`src/render/sealedModel.ts`) and any changed sizes into `ITEM_SIZES` and
   `ITEM_TRIANGLES` (`src/core/city/kits.ts`); the tests say which.

## The Low Poly Everything Bundle by EH98 (#1043)

The city upgrade (`docs/superpowers/specs/2026-12-12-city-upgrade-audit.md`)
cuts its cars, street props, facade relief and rooms from EH98's bundle,
bought by David on Fab. Its licence allows using, modifying and shipping the
models inside the game, with no attribution required, but **never
redistributing the source files** (.blend, .fbx, .obj, .glb) as they are or in
another pack. So the bundle lives only here, every kit cut from it is
`private: true`, and only the baked kits are committed. `tools/assets/kit.test.ts`
fails if any file under `assets/private/eh98/`, any copy of a pack's folder, or
any tracked model sharing a name with one of the packs' models is ever tracked.
The add-on scripts (`CityKitGenerator/`, `JapaneseStreetKit/`) are design-time
only: run them, if ever, inside Blender with `--disable-autoexec`, never in the
build.

| Pack | Folder | Used for |
|---|---|---|
| Low Poly City Mega Kit | `assets/private/eh98/LowPolyCityMegaKit_v1/LowPolyCityMegaKit/` | Street props (the `megaprops` kit, #1045, from `street_props/`), relief, rooms; the homes' flats' furniture (the `rooms` kit, #1290, from `interiors/`) |
| Low Poly Japanese Street | `assets/private/eh98/LowPolyJapaneseStreet_FBX_GLB_OBJ/LowPolyJapaneseStreet/` | Low-rise shopfronts, street dressing and accent trees (the `jsprops` kit, #1045, from `structures/`, `props/` and `nature/`), the air conditioner (`acunit`, #1060), the facade relief's shopfronts, their plain awnings (#1292) and balcony (`relief`, #1051, cut from `buildings/`) |
| River City | `assets/private/eh98/RiverCity_Models_v1.1/RiverCity/` | Cars (the `rivercars` kit, #1044, from `models/vehicles_city/`), towers, plaza props (the `rcprops` kit, #1045: a lamp, a bench and four landmarks), shop and lobby furniture cut from its venues (the `venue` kit, #1313, from `models/venues_with_interiors/`) |
| City Kit and Japanese Street add-ons | `assets/private/eh98/CityKitGenerator/`, `assets/private/eh98/JapaneseStreetKit/` | Read for their parameters only |
| Low Poly Supermarket | `assets/private/eh98/LowPolySupermarket_FBX_GLB_OBJ/LowPolySupermarket/` | The shop shelves and their goods (the `shopgoods` kit, #1061, from `fixtures/` and `products/`), the depots' boxed pallet (`depotstores`, #1213, from `props/`); the evacuation's carts, baskets, hand trucks and boxes (the `marketprops` kit, #1212, from `props/`); the shop units' floor fixtures (the `shopfit` kit, #1218, from `fixtures/`) |
| Low Poly Zombies & Military Checkpoint | `assets/private/eh98/LowPolyZombiesCheckpoint_FBX_GLB_OBJ/LowPolyZombiesCheckpoint/` | From its `checkpoint/` folder only: the evacuation checkpoints (the `checkposts` kit, #1211, from `barriers/`, `fences/`, `structures/` and `props/`) and the UN Spacy stores on the depots' aprons (the `depotstores` kit, #1213, from `structures/`, `props/` and `vehicles/`). Its `zombies/` folder is never read |
| Low Poly Destructible Props | `assets/private/eh98/LowPolyDestructibleProps_GLB_FBX_OBJ_BLEND/LowPolyDestructibleProps/` | The crates, carton, pallet and barrier that break into heaps (the `breakprops` kit, #1210) |
| Low Poly Utilities & Grime | `assets/private/eh98/LowPolyUtilitiesGrimeKit_GLB_FBX_OBJ_BLEND/LowPolyUtilitiesGrimeKit/` | The alleys' bin bags, cartons, litter, meter and junction boxes and floor stains (the `alleyprops` kit, #1216, from `clutter/`, `electrical/` and `decals/`). Never its wall grime |
| Low Poly Tactical City | `assets/private/eh98/LowPolyTacticalCity_Models_FBX_GLB_OBJ/LowPolyTacticalCity/` | The alleys' dumpster (the `alleyprops` kit, #1216, from `street/`); the shop units' coffee bar, cafe table, barber chair and counter (the `shopfit` kit, #1218, from `interior/`); whole buildings dropped onto lots, sealed, their rooms, cars and trees cut away (the `prefabs` kit, #1295, from `buildings/`; David, 2026-12-13). Never its signs or vehicles. One kit alone bakes with `npx tsx tools/assets/bake-one-kit.ts <kit>`, leaving every other committed kit as it is |
| Low Poly Hard-Surface Kitbash, Low Poly Utilities & Grime | `assets/private/eh98/LowPolyKitbashKit_Blender_GLB_FBX_OBJ/LowPolyKitbashKit/GLB/`, `assets/private/eh98/LowPolyUtilitiesGrimeKit_GLB_FBX_OBJ_BLEND/LowPolyUtilitiesGrimeKit/` | The depot bunker's room (the `bunkerdress` kit, #1214); the hold's wall base and end doors (the `holdjoin` kit, #1217: Kitbash's `Panels/`, `Vents_Exhausts/`, `Greebles/` and `Hydraulics/`, Utilities' `pipes/pipe_l_200`); the Prometheus's deck hardware (the `deckgear` kit, #2457, from Kitbash alone: `npx tsx tools/assets/bake-one-kit.ts deckgear`). The Kitbash `.blend` is never opened |
| Low Poly Sci-Fi Station | `assets/private/eh98/LowPolySciFiStation_FBX_GLB_OBJ/LowPolySciFiStation/` | The depots' store console (the `storeconsole` kit, #2176, from `props/console.glb` alone). From David's `Downloads/LowPolySciFiStation_FBX_GLB_OBJ.zip`; its `README.txt` holds its licence: use and modify in a game, never redistribute the models. Re-bake with `npx tsx tools/assets/bake-one-kit.ts storeconsole` |
| Low Poly Suburb | `assets/private/eh98/LowPolySuburb_FBX_GLB_OBJ/LowPolySuburb/` | The Earth town's homes (the `homes` kit, #2912, from `houses/`: ranch, colonial, bungalow, cape cod, farmhouse and mobile home, worn down first) and what is left in their yards (the `yards` kit, from `fences/` and `yard/`). Never its modern house, its duplex, its residents or dog. From David's `Downloads/LowPolySuburb_FBX_GLB_OBJ.zip`; its `README.txt` holds its licence: use and modify in a game, never redistribute the models |
| Low Poly Post-Apocalyptic City | `assets/private/eh98/LowPolyPostApocalypticCity_FBX_GLB_OBJ/LowPolyPostApocalypticCity/` | The one house in the `homes` kit that is all ruin (#2912, from `buildings/ruin_house/`), plus five standing ruins further out in the Earth town (`ruins` kit, #3405: `buildings/ruin_shop`, `ruin_shell`, `ruin_warehouse`, and `landmarks/ruin_gas_station`, `water_tower`). Never its skyscrapers, office, apartment, parking structure or `survivor/` pieces. From David's `Downloads/LowPolyPostApocalypticCity_FBX_GLB_OBJ.zip`; the same licence terms |
| Low Poly Nature Biomes | `assets/private/eh98/LowPolyNatureBiomes_FBX_GLB_OBJ/LowPolyNatureBiomes/` | The Earth town's plants and rocks ring by ring (`nature` kit, #3407: temperate oaks, birches, bushes, ferns, grass tufts, wildflowers, logs, stumps, dead trees, rocks, boulders; jungle `Vine_Hanging` on standing ruins; desert mesa rock, sandstone outcrops, rock arch, saguaros, prickly pear, Joshua trees, desert shrubs and grass, dead desert trees). Winter, jungle (except hanging vines), mushrooms, autumn maples, tumbleweed and ground tiles are left out. From `LowPolyNatureBiomes_FBX_GLB_OBJ.zip`; the same licence terms |
| (not a pack) Worn homes | `assets/private/eh98/WornHomes/` | Those houses worn down, written by `npx tsx tools/assets/homes.ts` from the two folders above. Run it before `npx tsx tools/assets/bake-one-kit.ts homes yards` |
| (not a pack) Standing ruins | `assets/private/eh98/WornRuins/` | The five standing ruins opened for walking and recoloured, written by `npx tsx tools/assets/ruins.ts` from Low Poly Post-Apocalyptic City above. Run it before `npx tsx tools/assets/bake-one-kit.ts ruins` |
| (not a pack) Earth nature | `assets/private/eh98/EarthNature/` | The thirty-eight Earth nature models harmonized to the town's cel palette and recentered on their trunks/bases, written by `npx tsx tools/assets/nature.ts` from Low Poly Nature Biomes above. The oaks, birches, dead trees (#4294), bushes and desert shrubs (#4504) are remodelled finer there (`tools/assets/finerTrees.ts`), the pack's own model kept as each one's `.far`. Run it before `npx tsx tools/assets/bake-one-kit.ts nature` |
| (not a pack) Earth salvage props | `assets/private/eh98/SalvageProps/` | The 28 salvage prop shells and removable parts (`salvage` kit, #3444), written by `npx tsx tools/assets/salvage.ts` from Kitbash (`kb_cylinder_cluster`, `kb_radiator`), Sci-Fi Station (`wall_damaged`, `server_rack`), City Mega Kit (`fuel_pump`, `fuel_pump_single`, `forklift`, `air_station`), Utilities & Grime (`ac_unit`), Post-Apocalyptic City (`dumpster_rusty`, `trash_bags`), Suburb (`lawn_mower`), Zombies & Military Checkpoint (`checkpoint/props/field_radio_table.glb` only — nothing else from Checkpoint), Japanese Street (`scooter`), and the committed `public/assets/alpha-fighter/picked/alpha.glb`. Run `npx tsx tools/assets/salvage.ts` before `npx tsx tools/assets/bake-one-kit.ts salvage` |
| Low Poly VFX (Godot) | `assets/private/eh98/LowPolyVFX_Godot4/` | Reference only: no meshes we load |

What each pack's materials become (a tint slot, unlit, dropped) is one table,
`tools/assets/eh98.ts`. To re-bake an EH98 kit, extract the bundle's zips into
the folders above, keeping their names, then follow the steps below.

## Re-baking them

1. Unzip each pack's glTF download (David's copies are in
   `Downloads/zipped_models/<folder>.zip`) into its folder above, so that
   `assets/private/<folder>/scene.gltf` and its `license.txt` exist.
2. `npm run assets`. With the sources present it bakes every kit; without
   one, it keeps that kit's committed output and says so.
3. `npm run assets:verify`, and commit what changed under `public/assets/kits/`.
4. Before pushing, `git status`: nothing under `assets/private/` or
   `assets/models/office/` may appear.

What the pipeline does with a pack, and why a missing source is not an error
for these seven only, is in `tools/assets/kit.ts` and `tools/assets/kits.ts`.
CI never has these sources: `npm run assets` there keeps the committed kits
byte for byte, so `assets:verify` passes, and every other asset is still
rebuilt and checked as before.

## A config change without the source fails (#1043)

Without a private kit's source, the pipeline keeps the kit's committed output.
So a change to that kit's entry in `tools/assets/kits.ts` (its items, scale,
recolour, rules or limits) on a machine that lacks the source would leave the
bake stale. To stop that, `kits.json` records each kit's `configHash` (a hash
of its config, `kitConfigHash` in `tools/assets/kit.ts`): `npm run assets`
refuses to keep a kit whose config no longer matches it, and
`tools/assets/kit.test.ts` fails in `ci:fast` until the kit is re-baked with
its source present. Whoever edits a private kit's config must re-bake it and
commit the result. A repaint function counts by its name only; a change inside
one still needs a re-bake by hand.
