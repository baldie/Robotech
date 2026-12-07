// SDF-1 surface variety (#183): the hull detail (looks.ts, #144) drew one
// plating over the whole ship. This varies it by part:
//
// - the Prometheus's deck gets a flight-deck surface: deck slabs, a matte
//   non-skid grain, tie-down points, wear and skid streaks, the catapult
//   track and its launch lane;
// - the Daedalus's flat deck (an amphibious assault ship, not a carrier:
//   Canon.md) gets the same slabs, grain and wear, and no flight-deck fittings;
// - the sides get large panels whose seams read from the spawn, 6 km out,
//   with access hatches, and plates and rivet rows inside them up close;
// - the bridge tower and head get tall narrow panels, the gun booms long
//   plates with ring bands.
//
// Telling the parts apart: material first, then the world normal. Every mesh
// of the model has one material and every material one part (the collision
// proxies in src/core/collision/sdf1.ts name them), so the material says
// "carrier", "assault", "tower" or "boom" for free, as a shader define. On
// the two arm ships the deck is the up-facing faces at deck height: the
// normal tells deck from side. Neither alone works: by material, the ships'
// flanks would be runway; by normal, every shoulder top and hip ledge would be.
//
// Like the plating, all of it is procedural in world space: no textures, no
// draw calls, nothing in assets/source. A taste call (constitution §2):
// `?surface=off` is the uniform plating of #144, the others the candidates on
// the decision card.
import { PROMETHEUS_DECK } from '../../core/intro/launch';
import { shipLength } from '../../core/sdf1';
import type { HullLook, SeamLayer } from './looks';

/** Rows of rivets, or bolt heads at this scale, along both sides of each plate seam. */
export interface Rivets {
	/** Metres between rivets along a row. */
	readonly spacing: number;
	/** Rivet radius, metres. */
	readonly radius: number;
	/** Metres from the seam to the row. */
	readonly inset: number;
	/** How much a rivet darkens the paint, 0-1. */
	readonly depth: number;
}

/** Inset hatches: an outlined panel inside some of the plates. */
export interface AccessPanels {
	/** The grid the hatches sit in, metres [along, across]. */
	readonly size: readonly [number, number];
	/** Share of cells that carry a hatch, 0-1. */
	readonly share: number;
	/** Metres from the cell edge to the hatch outline. */
	readonly inset: number;
	/** Outline width, metres. */
	readonly width: number;
	/** Outline darkness, 0-1. */
	readonly depth: number;
	/** The hatch's own tone: its albedo times 1 minus this. */
	readonly tone: number;
}

/** One part's plating: the seam layers of a HullLook, plus rivets and hatches. */
export interface PartLook {
	readonly sections: SeamLayer | null;
	readonly plates: SeamLayer | null;
	readonly fine: SeamLayer | null;
	/** Along the `plates` layer's seams, which this requires unstaggered. */
	readonly rivets: Rivets | null;
	readonly access: AccessPanels | null;
	/**
	 * Albedo variation per panel (the `sections` cells), +- this. Kept subtle:
	 * lined-up panels with a strong tone each read as a checkerboard, so the
	 * seams carry the panelling and the tone only breaks up the flat paint.
	 */
	readonly tone: number;
}

/** A deck: the up-facing faces of an arm ship at deck height. */
export interface DeckLook {
	/** Deck slabs: unstaggered, joints straight across and along the deck. */
	readonly slabs: SeamLayer;
	/** Non-skid grain: albedo variation +- this, at `grainSize` metres. */
	readonly grain: number;
	readonly grainSize: number;
	/** Albedo variation per slab, +- this. */
	readonly tone: number;
	/** Roughness added over the 0.35 paint: non-skid is matte. */
	readonly roughness: number;
	/** Tie-down points: a staggered grid of dark dots. */
	readonly tieDowns: {
		readonly spacing: readonly [number, number];
		readonly radius: number;
		readonly depth: number;
	} | null;
	/** Worn patches where the navy paint is scuffed toward bare deck, 0-1. */
	readonly wear: number;
	/** Skid and blast streaks along the deck, darkening up to this, 0-1. */
	readonly skid: number;
	/** The catapult track and its dashed lane edges on the Prometheus. */
	readonly catapult: boolean;
}

export type SurfaceId = 'off' | 'a' | 'b';

export interface SurfaceLook {
	readonly id: SurfaceId;
	readonly name: string;
	/** The Prometheus's flight deck. */
	readonly deck: DeckLook | null;
	/** The Daedalus's flat deck: no tie-downs, no catapult. */
	readonly flatDeck: DeckLook | null;
	/** The arm ships' flanks and every part not named below. */
	readonly sides: PartLook | null;
	/** The bridge tower and head (1016-1018). */
	readonly tower: PartLook | null;
	/** The main gun's twin booms (1001, 1002). */
	readonly booms: PartLook | null;
}

export type Part = 'hull' | 'carrier' | 'assault' | 'tower' | 'boom';

const PARTS: Readonly<Record<string, Part>> = {
	'1009': 'assault',
	'1011': 'carrier',
	'1016': 'tower',
	'1017': 'tower',
	'1018': 'tower',
	'1001': 'boom',
	'1002': 'boom'
};

/** The part a hull material belongs to (src/core/collision/sdf1.ts names them). */
export function partOf(material: string): Part {
	return Object.hasOwn(PARTS, material) ? PARTS[material]! : 'hull';
}

/**
 * The Prometheus's catapult track, world metres: down the line the fighter is
 * thrown along (launch.ts), from behind where it parks at the default run to
 * just short of the bow. Fixed, not moved by `?run=`: a track is part of the ship.
 */
export const CATAPULT = {
	z: PROMETHEUS_DECK.z,
	x0: PROMETHEUS_DECK.bowX - shipLength(90),
	x1: PROMETHEUS_DECK.bowX - shipLength(1),
	/** Half the launch lane's width: its dashed edges, either side of the track. */
	lane: 11
} as const;

// A long-axis layer: one set of seams only, the other spaced past any part.
const RINGS = 4096;

// The sides at three ranges. Panels (sections) about 27 x 14 px from the
// spawn, with 2.5 m seams that darken a pixel there by about a sixth: what
// reads as panelling at flying distance. Plates with rivet rows inside them
// on a close pass; fine plating only near the camera.
const SIDES: PartLook = {
	sections: { size: [192, 96], width: 2.5, depth: 0.5, bevel: 0.3, stagger: false },
	plates: { size: [24, 12], width: 0.35, depth: 0.22, bevel: 0.2, stagger: false },
	fine: { size: [8, 4], width: 0.15, depth: 0.08, bevel: 0.1 },
	rivets: { spacing: 1.5, radius: 0.16, inset: 0.6, depth: 0.35 },
	access: { size: [64, 48], share: 0.25, inset: 8, width: 1.5, depth: 0.45, tone: 0.14 },
	tone: 0.05
};

const TOWER: PartLook = {
	sections: { size: [RINGS, 40], width: 2.5, depth: 0.5, bevel: 0.3 },
	plates: { size: [4, 15], width: 0.25, depth: 0.2, bevel: 0.18, stagger: false },
	fine: null,
	rivets: { spacing: 1.2, radius: 0.14, inset: 0.45, depth: 0.3 },
	access: null,
	tone: 0.04
};

const BOOMS: PartLook = {
	sections: { size: [RINGS, 120], width: 5, depth: 0.55, bevel: 0.3 },
	plates: { size: [24, 60], width: 0.8, depth: 0.3, bevel: 0.2, stagger: false },
	fine: { size: [8, 10], width: 0.15, depth: 0.08, bevel: 0.1 },
	rivets: null,
	access: { size: [24, 60], share: 0.15, inset: 3, width: 0.8, depth: 0.4, tone: 0.1 },
	tone: 0.04
};

const DECK: DeckLook = {
	slabs: { size: [30, 15], width: 0.3, depth: 0.25, bevel: 0.12, stagger: false },
	tone: 0.03,
	grain: 0.12,
	grainSize: 0.9,
	roughness: 0.25,
	tieDowns: { spacing: [7, 7], radius: 0.3, depth: 0.55 },
	wear: 0.6,
	skid: 0.35,
	catapult: true
};

// The deck keeps the paint's sheen and its navy: the same layout, barely
// worn, so it reads as a painted ship's deck, not a road.
const PAINTED_DECK: DeckLook = { ...DECK, grain: 0.05, roughness: 0.05, wear: 0.2, skid: 0.2 };

/** The Daedalus's deck: the same surface, without a carrier's tie-downs, catapult and skid marks. */
function flat(deck: DeckLook): DeckLook {
	return { ...deck, tieDowns: null, catapult: false, skid: 0 };
}

export const SURFACES: Readonly<Record<SurfaceId, SurfaceLook>> = {
	off: {
		id: 'off',
		name: 'Uniform plating (#144)',
		deck: null,
		flatDeck: null,
		sides: null,
		tower: null,
		booms: null
	},
	a: {
		id: 'a',
		name: 'Flight deck, panelled hull',
		deck: DECK,
		flatDeck: flat(DECK),
		sides: SIDES,
		tower: TOWER,
		booms: BOOMS
	},
	b: {
		id: 'b',
		name: 'Painted navy deck, panelled hull',
		deck: PAINTED_DECK,
		flatDeck: flat(PAINTED_DECK),
		sides: SIDES,
		tower: TOWER,
		booms: BOOMS
	}
};

/** The guess shipped while the card waits (#183). */
export const DEFAULT_SURFACE: SurfaceId = 'a';

/** Reads `surface=` from a URL query string; unknown or missing values fall back to the default. */
export function pickSurface(search: string): SurfaceLook {
	const value = new URLSearchParams(search).get('surface')?.trim().toLowerCase();
	return value && Object.hasOwn(SURFACES, value)
		? SURFACES[value as SurfaceId]
		: SURFACES[DEFAULT_SURFACE];
}

/**
 * The surface a hull look carries, or null for none. It varies the plating,
 * so a look without plates (`?hull=a`, `off`) keeps its own.
 */
export function surfaceFor(hull: HullLook, surface: SurfaceLook): SurfaceLook | null {
	if (!hull.plates || (!surface.deck && !surface.sides)) return null;
	return surface;
}

/**
 * Low-power devices keep the shapes (slabs, panels, hatches, the lane) and
 * drop what is a pixel or two across: rivets, tie-downs, grain, fine plating.
 */
export function surfaceForDevice(surface: SurfaceLook, lowPower: boolean): SurfaceLook {
	if (!lowPower || (!surface.deck && !surface.sides)) return surface;
	const part = (p: PartLook | null) => (p ? { ...p, fine: null, rivets: null } : null);
	return {
		...surface,
		deck: surface.deck ? { ...surface.deck, grain: 0, tieDowns: null } : null,
		flatDeck: surface.flatDeck ? { ...surface.flatDeck, grain: 0 } : null,
		sides: part(surface.sides),
		tower: part(surface.tower),
		booms: part(surface.booms)
	};
}
