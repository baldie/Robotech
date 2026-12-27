# earth-pilot — the player's body on Earth (#3401)

A 3D print of the CVR-3 suit by EricBlend (Cults3D, CC BY as David reports it,
`license.txt`), a **modified version**: painted in David's colours, cut down and
given joints. In the game it is a suit with nobody named in it. The visor is
near-black, with nothing behind it.

| File | What it is |
|---|---|
| `suit.glb` | The body as printed, slimmed, painted, on 17 joints. `tools/assets/blender/earth_pilot.py` makes it from the download (`assets/private.md`) |
| `pilot.glb` | On foot: fitted to the on-foot rig's 23 joints. What the asset pipeline reads |
| `../earth-rider/rider.glb` | On the Cyclone and in its armour: the same body on the 22 joints, and with the clip `Change`, of `../cyclone-rider/rider.glb` (danyelon, CC BY 4.0) |

`npx tsx tools/pilot/suit.ts` makes the last two from the first.

Its colours are in `tools/pilot/suitPaint.json`; `lowerBody` is the pale the
Cyclone is to match. After changing one, run the Blender script, then `suit.ts`,
then `npm run assets`. The helmet's shell is red because that is the default of
the player's colour, which `src/core/livery` turns in the helmet's square of the
sheet (`CVR3_SHELL`).

`npx tsx tools/pilot/poses.ts <dir> assets/source/earth-pilot/pilot.glb` writes
copies standing in the rig's poses, for a look in any glTF viewer.
