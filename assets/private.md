# assets/private/ — sources that are never committed

The repo is public. Seven of Macross City's prop packs (#318) are under the
**Sketchfab Standard** licence, which allows their use in the game but not
redistribution of the raw files. So their sources live in `assets/private/`,
which `.gitignore` keeps out of git, and only the baked kits the game serves
(`public/assets/kits/<kit>/scene.glb`) are committed.

| Kit | Folder | Download (Sketchfab, glTF) |
|---|---|---|
| `car1` | `assets/private/low_poly_car_1/` | https://sketchfab.com/3d-models/low-poly-car-1-1632e7f111964c6f90ac99a66e51113f |
| `car2` | `assets/private/low_poly_car_2/` | https://sketchfab.com/3d-models/gol-quadrado-low-poly-0c78e3afb5144218aade8864bccf92fa |
| `car4` | `assets/private/low_poly_car_4/` | https://sketchfab.com/3d-models/low-poly-car-4-926bd3ccadfa4d04b7a69a0a127226b3 |
| `suv` | `assets/private/low_poly_suv/` | https://sketchfab.com/3d-models/low-poly-suv-90045d08b56a46e595070bbd18438800 |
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
`Prop/`, `Wall/`); his copy is in `assets/models/office/`, also git-ignored.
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

## Known gap: a config change CI cannot see

Without a private kit's source, the pipeline keeps the kit's committed output.
So if you change that kit's entry in `tools/assets/kits.ts` (its items, scale,
recolour or limits) on a machine that lacks the source, the output goes stale
and nothing fails: CI keeps the old bake and `assets:verify` passes. Whoever
edits a private kit's config must re-bake it with the source present and commit
the result. Storing a hash of each kit's config in `kits.json`, and refusing to
keep a kit whose hash has changed, would close this gap (#318 review).
