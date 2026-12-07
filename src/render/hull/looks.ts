// SDF-1 hull detail looks (#144), kept free of Babylon so they can be tested
// in node; index.ts turns one into a material plugin on the hull's materials.
//
// The hull's own textures are flat paint masks (navy, light grey, red, plus
// cyan and slate details) at 1,024 px over up to 1.2 km of canon hull, five
// times that in the game (Decisions/0014): one texel is metres across, so
// every paint edge is a soft ramp and the surfaces read as unfinished. None of
// this touches assets/source: the detail is procedural, in world space, and
// costs shader instructions, not textures or draw calls.
//
// The slice keeps the emissive maps of 1007, 1008 and 1016 (tools/assets/
// config.ts), so only the cyan windows glow. Every look but 'off' also zeroes
// the emissive factor of any hull material that has no map (index.ts
// applyHull): before #144 the maps were dropped and the legs glowed white.
//
// A taste call (constitution §2: guess, ship reversibly, log it). `?hull=off`
// is the hull before #144; the others are the candidates on its decision card.

/** One layer of seams: a grid of plates, projected along the surface's main axis. */
export interface SeamLayer {
	/** Plate size in world metres, [along, across]. Each row is shifted by its own random amount. */
	readonly size: readonly [number, number];
	/** Seam width in world metres. */
	readonly width: number;
	/** How much a seam darkens the paint, 0-1. */
	readonly depth: number;
	/** How far the plate edges tilt into the seam, for the sun to catch, 0-1. */
	readonly bevel: number;
	/** Shift each row by a random amount, as brickwork (the default); false lines the plates up. */
	readonly stagger?: boolean;
}

export type HullId = 'off' | 'a' | 'b' | 'c';

export interface HullLook {
	readonly id: HullId;
	readonly name: string;
	/** Snap the blurred paint masks back to their crisp palette edges. */
	readonly crispPaint: boolean;
	/** Large hull sections: the seams that still read kilometres out. */
	readonly sections: SeamLayer | null;
	/** Plates: read on the approach and from the deck. */
	readonly plates: SeamLayer | null;
	/** Fine plating, only near the camera; the first thing low-power devices drop. */
	readonly fine: SeamLayer | null;
	/** Per-plate albedo variation, +- this fraction. */
	readonly tone: number;
	/** Per-plate roughness variation, +- this, on the 0.35 base (scene.ts). */
	readonly sheen: number;
	/** Low-frequency grime over the sections, darkening up to this fraction. */
	readonly grime: number;
}

const SECTIONS: SeamLayer = { size: [320, 160], width: 2, depth: 0.28, bevel: 0.25 };
const PLATES: SeamLayer = { size: [64, 16], width: 0.6, depth: 0.2, bevel: 0.22 };
const FINE: SeamLayer = { size: [12, 4], width: 0.2, depth: 0.1, bevel: 0.12 };

export const HULLS: Readonly<Record<HullId, HullLook>> = {
	off: {
		id: 'off',
		name: 'Before #144',
		crispPaint: false,
		sections: null,
		plates: null,
		fine: null,
		tone: 0,
		sheen: 0,
		grime: 0
	},
	a: {
		id: 'a',
		name: 'Paint only: lit legs, crisp edges, no seams',
		crispPaint: true,
		sections: null,
		plates: null,
		fine: null,
		tone: 0,
		sheen: 0,
		grime: 0
	},
	b: {
		id: 'b',
		name: 'Plated: lines, plate tone, fine plating',
		crispPaint: true,
		sections: SECTIONS,
		plates: PLATES,
		fine: FINE,
		tone: 0.06,
		sheen: 0.12,
		grime: 0
	},
	c: {
		id: 'c',
		name: 'Weathered: plated, with grime',
		crispPaint: true,
		sections: { ...SECTIONS, depth: 0.45 },
		plates: { ...PLATES, depth: 0.4 },
		fine: FINE,
		tone: 0.1,
		sheen: 0.18,
		grime: 0.22
	}
};

/** The guess shipped while the card waits (#144). */
export const DEFAULT_HULL: HullId = 'b';

/** Reads `hull=` from a URL query string; unknown or missing values fall back to the default. */
export function pickHull(search: string): HullLook {
	const value = new URLSearchParams(search).get('hull')?.trim().toLowerCase();
	return value && Object.hasOwn(HULLS, value) ? HULLS[value as HullId] : HULLS[DEFAULT_HULL];
}

/** Low-power devices (devices/phone.ts isLowPower) keep the look but drop the fine plating and grime. */
export function hullForDevice(look: HullLook, lowPower: boolean): HullLook {
	return lowPower ? { ...look, fine: null, grime: 0 } : look;
}

/** True when the look draws anything; 'off' adds no plugin at all. */
export function hullActive(look: HullLook): boolean {
	return look.crispPaint || !!look.sections || !!look.plates || !!look.fine || look.grime > 0;
}

/**
 * The paint the hull textures are made of, sRGB 0-255, measured on
 * assets/source/sdf1/textures (2026-12-06): navy and light grey cover nearly
 * all of it, red the carrier arms' and torso bands, cyan and slate the bridge
 * windows and sensor details.
 */
export const PAINT = {
	navy: [16, 23, 41],
	grey: [188, 188, 188],
	red: [198, 5, 5],
	cyan: [2, 239, 254],
	slate: [65, 122, 151]
} as const satisfies Record<string, readonly [number, number, number]>;

export type Paint = keyof typeof PAINT;

/** Every mask is navy, grey and red; a few add one accent. */
export const BASE_PAINT: readonly Paint[] = ['navy', 'grey', 'red'];

/**
 * The materials whose base colour is a flat paint mask and so may be snapped
 * to PAINT, with the accent each one adds. 1017 (the green dome), 1019 and
 * 1020 (noisy greys) are painted texture, not masks, and the untextured ones
 * have nothing to snap. A material snaps only to its own paints: given all
 * five, the ramp between navy and grey passes nearest slate and cyan, and
 * every grey-to-navy edge grew a blue rim.
 */
export const PAINT_MASKS: Readonly<Record<string, Paint | null>> = {
	'1001': null,
	'1002': null,
	'1003': null,
	'1004': null,
	'1005': null,
	'1006': null,
	'1007': 'cyan',
	'1008': 'cyan',
	'1009': null,
	'1010': null,
	'1011': null,
	'1012': null,
	'1013': null,
	'1016': 'slate',
	'1021': null,
	'1022': null
};

/** The paints a material snaps to, or null when it is not a flat mask. */
export function paintsOf(material: string): readonly Paint[] | null {
	if (!Object.hasOwn(PAINT_MASKS, material)) return null;
	const accent = PAINT_MASKS[material];
	return accent ? [...BASE_PAINT, accent] : BASE_PAINT;
}

/** sRGB 0-255 to linear 0-1, as the shader sees albedo. */
export function toLinear(c: number): number {
	const s = c / 255;
	return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
