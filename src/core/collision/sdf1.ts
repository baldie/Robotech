import { shipPoint } from '../sdf1';
import { box, type Box } from './proxy';

/**
 * Collision proxies for the SDF-1, in world space, matching the ship as
 * src/render/scene.ts places it: the slice model with the glTF loader's own
 * right-to-left-handed conversion, no further rotation, scaled by SDF1_SCALE
 * (src/core/sdf1.ts) about the world origin. The figures below are the
 * canon-size measurement, with the ship at (-350, 0, 0); `span` scales each
 * box. Moving or turning the ship means re-measuring here.
 *
 * Measured 2026-12-05 from public/assets/sdf1/slice/scene.gltf, loaded through
 * Babylon's glTF loader on a NullEngine (the tools/assets/babylon.ts shims),
 * root placed at (-350, 0, 0), every vertex transformed by its mesh's world
 * matrix. The model stands upright in attack configuration: its 1,210 m runs
 * along Y (Canon.md: 1,210 m).
 *
 *   whole ship   x -653..-47   y -605..605   z -245..245
 *
 * Each proxy is the world-space bounding box of one mesh of the model (or,
 * where one mesh's box was mostly air, of the solid part of it), rounded to the
 * metre. Material names identify the meshes. The hull is low-poly and boxy, so
 * these boxes hug it to within a few metres at canon size; the craft's
 * collision sphere (7 m) covered the difference. At 5x that gap is up to about
 * 25 m of air in places, on the outside: the boxes bound their meshes, so a
 * craft can stop short of the hull but never inside it. Detail smaller than that — the rocket plates
 * between the hips (1019-1022), the leg fins (1023, 1024) — lies inside a
 * neighbouring proxy and is not modelled separately.
 */
function span(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box {
	return box(
		shipPoint({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }),
		shipPoint({ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 })
	);
}

export const sdf1Proxies: readonly Box[] = [
	// Legs (1007, 1008), the lower third of the ship.
	span(-576, -403, -605, -252, -175, -39),
	span(-576, -403, -605, -252, 37, 173),
	// Thighs (1005, 1006).
	span(-551, -440, -358, -134, -111, -36),
	span(-551, -440, -358, -134, 34, 109),
	// Torso (1010): the main block, and the back that only its top reaches.
	// Its front 15 m is split around a notch for the breach (beat 7): the
	// portal is a 30 x 20 m window at x -436, y -30..-10, z -15..15 (mission
	// PR #56, halved with the hole by #343). The notch is that window grown by
	// the 7 m collision sphere, cut back to x -450, so a craft anywhere in the
	// window can reach the portal plane and a few metres past it without being
	// pushed out.
	span(-575, -450, -201, 32, -54, 52),
	span(-450, -435, -201, -37, -54, 52),
	span(-450, -435, -3, 32, -54, 52),
	span(-450, -435, -37, -3, -54, -22),
	span(-450, -435, -37, -3, 22, 52),
	span(-638, -575, -15, 32, -54, 52),
	// Hips (1003, 1004).
	span(-552, -447, -86, 37, -129, -35),
	span(-552, -447, -86, 37, 32, 126),
	// Shoulders (1012, 1013).
	span(-525, -444, -114, 128, -245, -121),
	span(-525, -444, -114, 128, 121, 245),
	// The two carriers held out as forearms (1009 at -Z, 1011 at +Z): the deck
	// runs out to x -92 and -47, the island stands above it.
	span(-395, -92, -202, -118, -208, -120),
	span(-364, -273, -118, -98, -208, -120),
	// Out to z 245: 1011's deck overhangs to the hull's full half-width around
	// x -339..-260, y -126..-118 (#57 review measured vertices 18 m outside z 220).
	span(-395, -47, -202, -118, 114, 245),
	span(-360, -290, -118, -83, 110, 227),
	// Elbows joining the carriers to the shoulders (1026, 1014; 1025, 1015).
	span(-484, -395, -202, -118, -199, -128),
	span(-527, -445, -192, -90, -182, -143),
	span(-484, -395, -202, -118, 127, 198),
	span(-527, -445, -192, -90, 144, 183),
	// The main gun's twin booms (1001, 1002), to the top of the ship: wider at
	// the root than along the barrel.
	span(-653, -551, -145, 5, -127, -31),
	span(-639, -555, 5, 605, -127, -31),
	span(-653, -551, -145, 5, 29, 125),
	span(-639, -555, 5, 605, 29, 125),
	// Head (1017, 1018) and its mast (1016).
	span(-558, -487, 28, 70, -34, 40),
	span(-532, -500, 70, 158, -14, 11)
];

/**
 * The same hull with the breach notch filled: the chest as solid as it looks.
 * The notch only opens once the intruder has gone in (the mission's entry
 * phase); before that a craft could push 8 m into the visible chest through it
 * (#57 review). The plug's face is the notch's front, x -435, just proud of
 * the portal plane, so the craft stops short of the trigger.
 */
export const sdf1SealedProxies: readonly Box[] = [
	...sdf1Proxies,
	span(-450, -435, -37, -3, -22, 22)
];
