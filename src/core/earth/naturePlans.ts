/**
 * The Earth town's plants and rocks (#3407), from Low Poly Nature Biomes by
 * EH98: baked by `tools/assets/nature.ts` and `bake-one-kit.ts nature` into
 * the sealed `nature` kit.
 *
 * Every item says clearly what it is to the pilot, the Cyclone, shots and the
 * Invid:
 *  - **Trees (`NATURE_TREE_IDS`)**: solid trunk (`LAYER.POST`), canopy overhead
 *    is walked and shot under; felled by heavy blasts, never rammed by the Cyclone.
 *  - **Cover rocks (`NATURE_COVER_IDS`)**: boulders, mesa rocks, sandstone
 *    outcrops and the rock arch (`LAYER.STRUCTURE`): stop pilot, Cyclone, all
 *    shots and Invid sight (the rock arch is three boxes so you walk, ride,
 *    shoot and see straight through its 3.7 x 3.2 m opening).
 *  - **Solid props (`NATURE_SOLID_DRESSING_IDS`)**: cacti (saguaros by their
 *    trunks, prickly pear), small rocks, stumps and logs (`LAYER.DRESSING`):
 *    stop pilot, Cyclone and Earth shots, without falsely hiding a standing
 *    pilot from Invid sight.
 *  - **Soft foliage (`NATURE_OPEN_IDS`)**: bushes, desert shrubs, ferns, grass
 *    tufts, wild flowers and hanging vines: walk-through, ride-through,
 *    shoot-through and see-through.
 *
 * Engine-free, plain data.
 */
import { box, type Box } from '../collision/proxy';

export const NATURE_TREE_IDS = [
	'oak-a',
	'oak-b',
	'oak-c',
	'birch-a',
	'birch-b',
	'dead-tree',
	'dead-desert-tree',
	'joshua-tree'
] as const;
export type NatureTreeId = (typeof NATURE_TREE_IDS)[number];

/** Trees in leaf: remodelled finer near the eye, with a `.mid` copy and the pack's own as `.far` (#4294). */
export const NATURE_LEAFY_IDS = ['oak-a', 'oak-b', 'oak-c', 'birch-a', 'birch-b'] as const;
/** Dead trees, all limbs: finer near the eye, the pack's own as `.far` (#4294). */
export const NATURE_BARE_IDS = ['dead-tree', 'dead-desert-tree'] as const;
/** Bushes and desert shrubs: blobs of leaves as the trees' crowns, finer near the eye with the same copies (#4504). */
export const NATURE_BUSH_IDS = ['bush-a', 'bush-b', 'desert-shrub-a', 'desert-shrub-b'] as const;
/** The kit's coarser copies of those plants: drawn past a plant's own reach, never placed. */
export const NATURE_COPY_IDS = [
	...[...NATURE_LEAFY_IDS, ...NATURE_BUSH_IDS].flatMap((id) => [`${id}.mid`, `${id}.far`] as const),
	...NATURE_BARE_IDS.map((id) => `${id}.far` as const)
];

/** Big solid rocks & formations: stop pilot, Cyclone, all shots, AND Invid sight (LAYER.STRUCTURE). */
export const NATURE_COVER_IDS = [
	'boulder',
	'rock-c',
	'mesa-rock',
	'rock-arch',
	'sandstone-b',
	'sandstone-c'
] as const;
export type NatureCoverId = (typeof NATURE_COVER_IDS)[number];

/** Solid cacti, smaller rocks, stumps and logs: stop pilot, Cyclone and Earth shots (LAYER.DRESSING). */
export const NATURE_SOLID_DRESSING_IDS = [
	'saguaro-a',
	'saguaro-b',
	'saguaro-c',
	'prickly-pear',
	'rock-a',
	'rock-b',
	'rock-flat',
	'sandstone-a',
	'stump',
	'log-a',
	'log-b'
] as const;
export type NatureSolidDressingId = (typeof NATURE_SOLID_DRESSING_IDS)[number];

/** Walk-through soft foliage: grass, ferns, flowers, low shrubs, and wall-draped vines. */
export const NATURE_OPEN_IDS = [
	'bush-a',
	'bush-b',
	'fern-a',
	'fern-b',
	'grass-a',
	'grass-b',
	'flower-yellow',
	'flower-white',
	'flower-purple',
	'vine',
	'desert-shrub-a',
	'desert-shrub-b',
	'desert-grass'
] as const;
export type NatureOpenId = (typeof NATURE_OPEN_IDS)[number];

export const NATURE_IDS = [
	...NATURE_TREE_IDS,
	...NATURE_COVER_IDS,
	...NATURE_SOLID_DRESSING_IDS,
	...NATURE_OPEN_IDS
] as const;
export type NatureId = (typeof NATURE_IDS)[number];

const TREE_SET: ReadonlySet<string> = new Set(NATURE_TREE_IDS.map((id) => `nature/${id}`));
const COVER_SET: ReadonlySet<string> = new Set(NATURE_COVER_IDS.map((id) => `nature/${id}`));
const OPEN_SET: ReadonlySet<string> = new Set(NATURE_OPEN_IDS.map((id) => `nature/${id}`));

/** Whether `item` is a Nature Biomes tree (trunk on LAYER.POST, breakable as a tree). */
export const isNatureTree = (item: string): boolean => TREE_SET.has(item);
/** Whether `item` is a big Nature Biomes rock/formation (solid + Invid cover on LAYER.STRUCTURE). */
export const isNatureCover = (item: string): boolean => COVER_SET.has(item);
/** Whether `item` is soft walk-through Nature Biomes foliage (no collision box). */
export const isNatureOpen = (item: string): boolean => OPEN_SET.has(item);

/** Measured trunk half-width (m, at scale 1) for each tree item, for trunk collision. */
export const NATURE_TRUNK_RADIUS: Readonly<Record<NatureTreeId, number>> = {
	'oak-a': 0.28,
	'oak-b': 0.28,
	'oak-c': 0.37,
	'birch-a': 0.18,
	'birch-b': 0.18,
	'dead-tree': 0.24,
	'dead-desert-tree': 0.24,
	'joshua-tree': 0.24
};

/**
 * Local collision boxes (in the item's own frame, already scaled to `[w, h, d]`,
 * ground at y = 0) for non-tree `nature/` items:
 *  - Soft foliage: `[]`
 *  - Rock arch: two solid pillars + overhead lintel, leaving a ~3.7 x 3.2 m passable opening
 *  - Saguaros: trunk column matching the main stem (not the empty air under their arms)
 *  - Rocks, boulders, mesa rock: snug core fitted inside their tapered low-poly hull
 *  - Stumps, logs, prickly pear: snug fitted box
 */
export function natureLocalBoxes(id: NatureId, w: number, h: number, d: number): Box[] {
	if (OPEN_SET.has(`nature/${id}`)) return [];
	switch (id) {
		case 'rock-arch': {
			// Raw 8.02 x 5.05 x 2.44 m: left pillar x [-0.49w, -0.24w], right pillar [0.24w, 0.49w],
			// opening width ~0.46w (~3.7 m), opening clearance ~0.63h (~3.2 m), lintel 0.63h..h.
			const pillarW = w * 0.24;
			const pillarX = w * 0.365;
			const hd = d * 0.4;
			const lintelY0 = h * 0.63;
			return [
				box({ x: -pillarX, y: h / 2, z: 0 }, { x: pillarW / 2, y: h / 2, z: hd }),
				box({ x: pillarX, y: h / 2, z: 0 }, { x: pillarW / 2, y: h / 2, z: hd }),
				box({ x: 0, y: (lintelY0 + h) / 2, z: 0 }, { x: w * 0.42, y: (h - lintelY0) / 2, z: hd })
			];
		}
		case 'mesa-rock': {
			// Tapered sandstone pillar (5.6 x 6.0 x 5.2 m): wide lower tier + slightly narrower cap.
			const mid = h * 0.52;
			return [
				box({ x: 0, y: mid / 2, z: 0 }, { x: w * 0.42, y: mid / 2, z: d * 0.42 }),
				box({ x: 0, y: (mid + h) / 2, z: 0 }, { x: w * 0.36, y: (h - mid) / 2, z: d * 0.36 })
			];
		}
		case 'boulder':
			return [box({ x: 0, y: h * 0.46, z: 0 }, { x: w * 0.4, y: h * 0.46, z: d * 0.4 })];
		case 'sandstone-c':
		case 'sandstone-b':
		case 'rock-c':
			return [box({ x: 0, y: h * 0.47, z: 0 }, { x: w * 0.4, y: h * 0.47, z: d * 0.4 })];
		case 'rock-a':
		case 'rock-b':
		case 'rock-flat':
		case 'sandstone-a':
			return [box({ x: 0, y: h * 0.45, z: 0 }, { x: w * 0.42, y: h * 0.45, z: d * 0.42 })];
		case 'saguaro-a': {
			// Main trunk radius 0.36 m at scale 1 (scaled proportionally with height).
			const r = h * (0.35 / 4.53);
			return [box({ x: 0, y: h / 2, z: 0 }, { x: r, y: h / 2, z: r })];
		}
		case 'saguaro-b': {
			const r = h * (0.42 / 6.03);
			return [box({ x: 0, y: h / 2, z: 0 }, { x: r, y: h / 2, z: r })];
		}
		case 'saguaro-c': {
			const r = h * (0.24 / 2.63);
			return [box({ x: 0, y: h / 2, z: 0 }, { x: r, y: h / 2, z: r })];
		}
		case 'prickly-pear':
			return [box({ x: 0, y: h / 2, z: 0 }, { x: w * 0.44, y: h / 2, z: Math.max(d * 0.45, 0.2) })];
		case 'stump':
			return [box({ x: 0, y: h / 2, z: 0 }, { x: w * 0.42, y: h / 2, z: d * 0.42 })];
		case 'log-a':
		case 'log-b':
			return [box({ x: 0, y: h / 2, z: 0 }, { x: w * 0.48, y: h / 2, z: d * 0.45 })];
		default:
			return [];
	}
}
