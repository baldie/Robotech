# pilot-cvr3 — the pilot on Earth (#2911)

The rider in CVR-3 armour that came with David's Cyclone (danyelon, CC BY 4.0,
`license.txt`), made to walk. Nobody in particular: no head inside the helmet,
the visor dark, the maker's blue markings painted over.

The game draws `../earth-pilot` in its place since #3401; this is kept to go back to.
`tools/pilot/cvr3.ts` makes `pilot.glb`
from `assets/source/cyclone-rider/rider.glb` (#3068):

    npx tsx tools/pilot/cvr3.ts

10,003 triangles in one primitive, one 1024 atlas, the on-foot rig's 23 joints,
no clips. Its knees, hips and shoulders are moved to where
`src/core/onfoot/pilotRig` PILOT_REST has them and its arms made as long as
`pilot-trellis`'s, so every pose, stride and held thing fits both.

`npx tsx tools/pilot/poses.ts <dir> assets/source/pilot-cvr3/pilot.glb` writes
copies standing in the rig's poses, for a look in any glTF viewer.
