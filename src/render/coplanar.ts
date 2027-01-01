// The one coplanar rule (#1028): everything drawn on, or flush with, another
// surface registers here as an overlay kind, and takes its depth bias from
// here. Folds in #486's decalDepth (lane paint, signs, posters, scorch,
// broken panes, glitter) and the loose `zOffset = -2`s it never reached
// (depot fittings, the cassette signs, the pilot's contact shadow), and adds
// the doors and shutters, which had none and flickered (#1028).
//
// Why a polygon offset, and why in layers. A material's zOffset is the
// polygon offset's slope factor: it pulls a face forward by how steeply its
// depth runs across the pixel, which is nothing for a face seen square on.
// zOffsetUnits adds a constant: whole steps of the depth buffer, whatever its
// bits, so the pull grows with distance exactly as the depth buffer coarsens.
// A lift alone does not: a step of a 24-bit buffer is about r² / (near · 2²⁴)
// metres at range r, so with the flight camera's near (2.5 m) a 5 cm lift is
// under four steps past 700 m, and on foot (near 0.1 m, core/camera/hull)
// past 150 m. The hold is 2.4 km long. So a lift keeps an overlay off its
// surface up close, where the offset is a hair, and the offset carries it
// where the lift falls under the buffer's grain.
//
// The offset only settles who wins if the two faces carry different ones: a
// scorch mark pulled forward as far as the lane paint under it ties with it
// again (they both used decalDepth's one value). So each kind names what it
// lies on, and its layer is one more than the highest of those: a mark over
// paint is pulled further than the paint, a door's hazard edge further than
// its leaf, its leaf further than the wound round it. The pull, slope and
// constant both, is the kind's layer times its base.
//
// The guard: coplanar.test.ts checks every kind is used and carries its pull,
// and that nothing in src/ sets a zOffset outside this file;
// coplanarGuard.ts finds faces within GUARD_EPSILON of each other's plane
// that the rule does not order, and its tests run it over the doors.
import type { Material } from '@babylonjs/core/Materials/material';
import { FOOT_NEAR } from '../core/camera/hull';
import { CITY_LOOK } from './city/looks';

/** Depth steps a layer is pulled toward the eye, square on: a few, for rounding between two meshes' corners. */
export const STEPS_PER_LAYER = 4;

/** Bits in the depth buffer: WebGL's default depth attachment, which the engine keeps. */
export const DEPTH_BITS = 24;

/**
 * Metres one step of the depth buffer spans at `range` m from a camera whose
 * near plane is `near` m: depth is stored as 1 - near / z (the far plane, 30 km,
 * changes it by a part in 10⁵), in 2^DEPTH_BITS steps, so a step is
 * range² / (near · 2^DEPTH_BITS). It grows with the square of the range.
 */
export function depthStep(range: number, near: number): number {
	return (range * range) / (near * 2 ** DEPTH_BITS);
}

/**
 * Where faces are seen from, for FIGHT_GAP (#1531): the haze's near edge
 * (CITY_LOOK, 90 m). Nearer than that the city draws at full contrast; it is
 * the street a pilot on foot looks down, and a mech's own block.
 */
export const FIGHT_RANGE = CITY_LOOK.hazeRange[0];

/**
 * Metres: two same-facing faces over the same ground nearer each other's plane
 * than this fight at play distance, and the coplanar checks (render/city/coplanar)
 * count them as one plane (#1531). It is the rule's own margin, STEPS_PER_LAYER
 * depth steps, at FIGHT_RANGE from the camera with the finest near plane, the
 * pilot's on foot (FOOT_NEAR, 0.1 m), whose steps are the coarsest:
 * 4 · 90² / (0.1 · 2²⁴) ≈ 1.9 cm. The mech's camera (near 2.5 m) holds the same
 * gap out to 450 m. Farther than that, no fixed gap holds (it would want 2 m on
 * foot at 900 m): a face drawn on another is ordered by this rule's offset,
 * which grows with the depth step, or the hidden one is not drawn at all.
 */
export const FIGHT_GAP = STEPS_PER_LAYER * depthStep(FIGHT_RANGE, FOOT_NEAR);

interface OverlayDef {
	/** What it is, for the list in the PR and the tests' messages. */
	readonly about: string;
	readonly issue: number;
	/** The kinds it may be drawn over; none: it lies only on plain geometry (a road, a wall). */
	readonly on: readonly string[];
	/** The slope factor a layer: 2, or 1 where a face seen edge on must not pull through a corner. */
	readonly slope: 1 | 2;
}

/** Every flat thing drawn on another surface. Add a kind here before drawing a new one. */
export const OVERLAYS = {
	// Layer 1: flush with plain geometry, most writing depth.
	lanePaint: { about: 'Lane paint on the road', issue: 486, on: [], slope: 2 },
	sign: { about: 'Sign lettering on the facades', issue: 486, on: [], slope: 1 },
	billboard: { about: 'Billboard art on its board', issue: 486, on: [], slope: 1 },
	shutter: { about: 'Shop shutters in their openings', issue: 486, on: [], slope: 2 },
	farDoor: { about: 'Far doors and shutters, drawn as one quad', issue: 486, on: [], slope: 2 },
	glassPane: { about: 'Broken window panes on their wall', issue: 486, on: [], slope: 2 },
	glassFlake: { about: 'Broken-glass glitter on the pavement', issue: 486, on: [], slope: 2 },
	liftButtons: { about: 'Lift call buttons on the wall', issue: 486, on: [], slope: 2 },
	liftGlyph: { about: 'Lift floor numbers and arrows on the wall', issue: 486, on: [], slope: 2 },
	evacuation: { about: 'Evacuation things lying on the ground', issue: 486, on: [], slope: 2 },
	depotFittings: {
		about: 'Repair depot fittings on the ground and wall',
		issue: 1028,
		on: [],
		slope: 2
	},
	tvScreen: { about: 'A lit TV screen in its bezel', issue: 1059, on: [], slope: 2 },
	cassetteSign: { about: 'Cassette site signs', issue: 1028, on: [], slope: 1 },
	cassetteArt: { about: 'Cracked cassette art on its case', issue: 1028, on: [], slope: 2 },
	breachWound: {
		about: 'The torn wound and frame round an end-wall breach or raid hole, on the wall',
		issue: 1028,
		on: [],
		slope: 2
	},
	hiveFloor: {
		about: "The burnt earth of the Invid hive's crater, on the ground",
		issue: 4365,
		on: [],
		slope: 2
	},
	kitFloor: {
		about: "The flats' floor tiles, laid over the building's floor",
		issue: 1515,
		on: [],
		slope: 2
	},
	// Kit pieces thinner than core/city/kits FLAT_ITEM: paper, stains, desk pads, rugs (#1515).
	kitFlat: {
		about: 'Paper-thin kit pieces lying on a floor, a desk, a tile or the street',
		issue: 1515,
		on: ['kitFloor', 'lanePaint'],
		slope: 2
	},
	lampPool: {
		about: "City lights' pools of lamplight on the pavement and the road",
		issue: 2443,
		on: ['lanePaint', 'glassFlake', 'evacuation', 'kitFlat'],
		slope: 2
	},
	headlight: {
		about: "A driven car's headlights on the tunnel's road and lane paint",
		issue: 2461,
		on: ['lanePaint', 'glassFlake', 'evacuation', 'kitFlat'],
		slope: 2
	},
	thrustLight: {
		about: "The light of a flying Invid Scout's ball of thrust on the ground or a roof",
		issue: 3301,
		on: ['lanePaint', 'glassFlake', 'evacuation', 'kitFlat'],
		slope: 2
	},
	// Marks: blended, writing no depth, over the road, the walls and whatever lies on them.
	scorch: {
		about: 'Exhaust scorch',
		issue: 486,
		on: ['lanePaint', 'glassFlake', 'evacuation', 'sign', 'shutter', 'farDoor'],
		slope: 2
	},
	wreckScorch: {
		about: 'Scorch round a wreck',
		issue: 486,
		on: ['lanePaint', 'glassFlake', 'evacuation', 'sign', 'shutter', 'farDoor'],
		slope: 2
	},
	tyreMark: {
		about: "A sliding Cyclone's tyre marks on the road",
		issue: 3587,
		on: ['lanePaint', 'glassFlake', 'evacuation'],
		slope: 2
	},
	bulletHole: {
		about: 'Bullet holes',
		issue: 483,
		on: ['lanePaint', 'sign', 'billboard', 'shutter', 'farDoor', 'glassPane'],
		slope: 2
	},
	hopCrack: {
		about: 'Hop cracks on the street and roofs',
		issue: 804,
		on: ['lanePaint', 'glassFlake', 'evacuation'],
		slope: 2
	},
	hallShadow: {
		about: "The Destroids' and generators' shadows on the hangar hall's floor and its hazard strip",
		issue: 1489,
		on: [],
		slope: 2
	},
	pilotContact: {
		about: "The pilot's contact shadow on the floor",
		issue: 1028,
		on: ['lanePaint', 'glassFlake', 'evacuation'],
		slope: 2
	},
	// The end wall's doors and a raid's shutter, stacked in the wall's opening
	// (the space behind it is a box behind the wall since #1398, on nothing).
	doorLeaf: {
		about: "End-wall door leaves and a raid hole's shutter",
		issue: 1028,
		on: ['breachWound'],
		slope: 2
	},
	doorEdge: {
		about: "Hazard edges of door leaves and of a shutter's",
		issue: 1028,
		on: ['doorLeaf'],
		slope: 2
	},
	// 0.08 m over the Prometheus deck, seen from 100 m and more: it lost every
	// pixel to the deck until it had a pull (#2276).
	deckStrobe: {
		about: 'Prometheus runway guide strobes on the carrier deck',
		issue: 2276,
		on: [],
		slope: 2
	}
} as const satisfies Record<string, OverlayDef>;

export type OverlayKind = keyof typeof OVERLAYS;

export const OVERLAY_KINDS = Object.keys(OVERLAYS) as OverlayKind[];

const layers = new Map<string, number>();
/** How many overlays deep `kind` sits: 1 on plain geometry, one more than the highest it lies on. */
export function overlayLayer(kind: OverlayKind, seen: readonly string[] = []): number {
	const known = layers.get(kind);
	if (known !== undefined) return known;
	if (seen.includes(kind))
		throw new Error(`overlay kinds lie on each other in a loop: ${[...seen, kind].join(' > ')}`);
	const on = OVERLAYS[kind].on as readonly string[];
	let layer = 1;
	for (const under of on) {
		if (!(under in OVERLAYS)) throw new Error(`overlay ${kind} lies on unknown kind ${under}`);
		layer = Math.max(layer, overlayLayer(under as OverlayKind, [...seen, kind]) + 1);
	}
	layers.set(kind, layer);
	return layer;
}

/** The pull `kind` takes: zOffset (slope factor) and zOffsetUnits (depth steps), both toward the eye. */
export function overlayPull(kind: OverlayKind): { zOffset: number; zOffsetUnits: number } {
	const layer = overlayLayer(kind);
	return { zOffset: -OVERLAYS[kind].slope * layer, zOffsetUnits: -STEPS_PER_LAYER * layer };
}

const KIND = Symbol('overlay');
type Tagged = Material & { [KIND]?: OverlayKind };

/** Registers `material` as `kind`: puts it in front of what it lies on, at any range and any slant. */
export function coplanar(material: Material, kind: OverlayKind): void {
	const pull = overlayPull(kind);
	material.zOffset = pull.zOffset;
	material.zOffsetUnits = pull.zOffsetUnits;
	(material as Tagged)[KIND] = kind;
}

/** The kind `material` was registered as, or null: not an overlay. */
export function overlayKindOf(material: Material | null | undefined): OverlayKind | null {
	return (material as Tagged | null | undefined)?.[KIND] ?? null;
}
