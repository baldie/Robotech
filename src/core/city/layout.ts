import { seeded } from '../breach/random';
import type { Levels } from './levels';
import { roofDressing, type RoofMemory } from './roofs';
import { withTallLobbies } from './tallLobby';

/**
 * Macross City inside the SDF-1 (#216): the shell the interior biome stands
 * on. Engine-free and seeded: the same seed is the same city, a new seed a new
 * one (street rhythm, buildings, roofs and clutter all reroll).
 *
 * The frame is the city's own: metres, y up from the street, x along the hold
 * toward the window wall at +x, z across it. The hold is not measured from the
 * SDF-1 model: the city is its own biome (render/city), and its size is a
 * guess at what reads as a city at the ship's 5x scale (Decisions/0014),
 * cheap to change here.
 *
 * Scale is the mecha's: a Guardian stands 11.3 m and a Battloid 4.0 m
 * (Canon.md). Floors are 4 m, streets at least two Guardians wide.
 */
export const GUARDIAN_HEIGHT = 11.3;
export const BATTLOID_HEIGHT = 4;

export const CITY = {
	x0: -1200,
	x1: 1200,
	z0: -700,
	z1: 700,
	/** The ceiling plate's underside, above the street. */
	ceiling: 440,
	/** How far the ceiling's main girders hang below it. */
	girderDepth: 18,
	/** Open promenade between the last street and the window wall. */
	esplanade: 120,
	/** Storey height: the facades' window rhythm follows it. */
	floor: 4
} as const;

/** How deep the window wall's sill and frame stand in from the hold's end. */
export const WINDOW_DEPTH = 6;
/** The pilasters down both long walls: half-width along x, depth off the wall. */
export const PILASTER = { half: 6, depth: 8 } as const;

/** Where the main girders cross the hold, and the pilasters under their ends stand: x of each. */
export function pilasters(): number[] {
	const out: number[] = [];
	for (let x = CITY.x0 + 80; x < CITY.x1 - 20; x += 160) out.push(x);
	return out;
}

/** Clear air kept between the highest thing on any roof and the girders. */
export const AIRSPACE = 220;
/** The tallest roof, clutter included, stays under this. */
const MAX_TOP = CITY.ceiling - CITY.girderDepth - AIRSPACE;

export const SIDEWALK = 6;
const STREET = 26;
const AVENUE = 32;
const BOULEVARD = 52;
const MEDIAN = 10;
const PERIMETER = 30;

export interface Rect {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

export interface Street {
	/** 'x': runs along x, at z = `at`. 'z': runs along z, at x = `at`. */
	readonly axis: 'x' | 'z';
	readonly at: number;
	readonly width: number;
	/** Planted median down the middle; 0 for none. */
	readonly median: number;
	readonly from: number;
	readonly to: number;
}

export type Facade = 'plain' | 'ribbon' | 'grid' | 'fins' | 'curtain' | 'panel' | 'banded';
/** `chamfer`: a box with its four upright corners cut off, by `chamfer` metres. */
export type Shape = 'box' | 'cylinder' | 'wedge' | 'chamfer';

export interface Part extends Rect {
	readonly shape: Shape;
	readonly y0: number;
	readonly y1: number;
	readonly facade: Facade;
	/** Index into PALETTE. */
	readonly color: number;
	/** Shop fronts along the bottom storey. */
	readonly shops: boolean;
	/**
	 * Cylinder only: turned half a side and widened so four of its sixteen sides
	 * lie flat on its rect's edges, where a street door can open (#243 lobbies).
	 */
	readonly flush?: boolean;
	/** Chamfer only: how much is cut off each corner. */
	readonly chamfer?: number;
	/** Wedge only: the side whose top edge drops, and by how much. */
	readonly slope?: { readonly side: 'x0' | 'x1' | 'z0' | 'z1'; readonly drop: number };
}

/**
 * Whether a part shows an underside (#401): it floats above the building's lowest
 * part and the part under it does not cover its whole footprint. Stacked parts
 * keep their hidden bottoms off, so a floor inside stays a floor.
 */
export function overhangs(parts: readonly Part[], i: number): boolean {
	const p = parts[i]!;
	if (i === 0) return false;
	const low = Math.min(...parts.map((q) => q.y0));
	if (p.y0 <= low) return false;
	const q = parts[i - 1]!;
	const covered =
		q.shape === 'box' &&
		q.y1 >= p.y0 &&
		q.y0 <= p.y0 &&
		q.x0 <= p.x0 &&
		q.x1 >= p.x1 &&
		q.z0 <= p.z0 &&
		q.z1 >= p.z1;
	return !covered;
}

/** `lobby` (#243): a round glass lobby on a street corner, a block standing over it. */
export type Archetype = 'block' | 'stepped' | 'podium' | 'round' | 'wedge' | 'chamfer' | 'lobby';
/** `pad`: a helipad, its ring and "H" painted on. `dome`: a dome on a low drum. */
export type Roof = 'plant' | 'garden' | 'glass' | 'pad' | 'dome' | 'bare';

export interface Building {
	readonly lot: Rect;
	readonly archetype: Archetype;
	readonly roof: Roof;
	/** Bottom to top; each stands on the one below. */
	readonly parts: readonly Part[];
	/** A raised rim round the top roof. */
	readonly parapet: boolean;
	/**
	 * A UN Spacy depot (#446, core/depot/depots withDepots): squat concrete,
	 * roll-up doors, drawn as its own prefab. Only with Options > Experimental
	 * > Repair on; absent on every ordinary building.
	 */
	readonly depot?: true;
	/**
	 * A double-height ground floor (#633, core/city/tallLobby): its lobby's
	 * ceiling two storeys up, the floor between left out, the two storeys
	 * glazed as one from outside. Chosen with the city (cityLayout); absent
	 * on every other building and with `?atrium=off`.
	 */
	readonly tallLobby?: true;
}

export type PropKind =
	| 'lamp'
	| 'hydrant'
	| 'crate'
	| 'canister'
	| 'tree'
	| 'planter'
	| 'car'
	| 'bench'
	| 'ac'
	| 'tank'
	| 'skylight'
	| 'mast'
	| 'vent'
	| 'shrub'
	/** A traffic light on a street corner, its arm out over the road. */
	| 'signal'
	/** The show's long low sedan, and a van: the cars that are not the wedge. */
	| 'sedan'
	| 'van'
	/** A roof dome on its drum; `size` is its radius in metres. */
	| 'dome'
	/** Roof machinery (#337, roofs.ts). `duct`: `size` x 10 m long. */
	| 'chiller'
	| 'duct'
	| 'housing'
	/** The stair's headhouse on a roof it comes up onto (#409, roofs.ts): the core's footprint, its door facing +z. */
	| 'headhouse'
	| 'stilt'
	| 'dish'
	| 'aerial'
	/** A railing along a roof edge: `size` is its length in metres. */
	| 'rail'
	/** A red warning light, `height` above `y`; `size` is its blink phase 0-1, `color` 0 on a mast, 1 on its own post. */
	| 'beacon';

export interface Prop {
	readonly kind: PropKind;
	readonly x: number;
	/** The ground (or roof) it stands on. */
	readonly y: number;
	readonly z: number;
	/** Radians about +y. */
	readonly yaw: number;
	/** Size multiplier on the kind's own. */
	readonly size: number;
	/** Top of the prop above `y`, for clearance checks. */
	readonly height: number;
	/** Index into PALETTE, for the props that take a body colour. */
	readonly color: number;
}

/** A raised walkway over a street, between two buildings. */
export interface Bridge extends Rect {
	/** Deck height. */
	readonly y: number;
	readonly axis: 'x' | 'z';
}

export interface Sign {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Outward facing direction about +y, radians (0 = +z). */
	readonly yaw: number;
	readonly width: number;
	readonly height: number;
	readonly label: string;
	/** Index into SIGN_COLOURS. */
	readonly style: number;
	/** A billboard on legs on a roof's street edge, not a board on a shopfront. */
	readonly roof?: boolean;
	/**
	 * The building whose shopfront it hangs over (an index into `buildings`):
	 * the shop's kind, as a passer-by reads it (#655: Minmei's disc is in a
	 * RECORDS shop, the stereo in a RADIO one). Absent on a roof's billboard.
	 */
	readonly building?: number;
}

/** A straight piece of the elevated highway's deck: its centre, heading and length. */
export interface DeckSpan {
	readonly x: number;
	readonly z: number;
	/** The heading of its length about +y, radians (0 = +z, like a prop's yaw). */
	readonly yaw: number;
	readonly length: number;
}

/**
 * The elevated highway (#243): out of the hold's far wall along one street,
 * round a curve over a corner block, then across the city to a long wall.
 */
export interface Highway {
	readonly width: number;
	/** The deck's top. */
	readonly y: number;
	/** The deck's thickness: its underside is `y - depth`. */
	readonly depth: number;
	readonly spans: readonly DeckSpan[];
	/** Where its columns stand. */
	readonly pylons: readonly { readonly x: number; readonly z: number }[];
}

/** An overhead signal gantry across the boulevard (#243): the beam's footprint, its height and its posts. */
export interface Gantry extends Rect {
	readonly y0: number;
	readonly y1: number;
	/** z of each upright: one on each sidewalk, one on the median. */
	readonly posts: readonly number[];
	/** Which way along x its signal heads face: toward the traffic coming at them. */
	readonly facing: 1 | -1;
}

/** A striped awning over a shopfront (#243), in the frame of the wall it hangs from. */
export interface Awning {
	readonly x: number;
	readonly z: number;
	/** Outward from the wall, like a sign's. */
	readonly yaw: number;
	readonly width: number;
	/** How far it reaches out over the sidewalk. */
	readonly depth: number;
	/** Its top edge, against the wall. */
	readonly y: number;
	/** How far its front edge hangs below `y`. */
	readonly drop: number;
	/** Index into the awning colours (render/city/build). */
	readonly style: number;
}

export interface WindowWall {
	readonly x: number;
	/** The solid wall below the glass. */
	readonly sill: number;
	/** z of each vertical mullion. */
	readonly columns: readonly number[];
	/** y of each horizontal transom. */
	readonly rows: readonly number[];
}

/** Parks and plazas: open blocks. */
export interface Open extends Rect {
	readonly kind: 'park' | 'plaza';
}

export interface CityLayout {
	readonly seed: number;
	readonly streets: readonly Street[];
	readonly buildings: readonly Building[];
	readonly open: readonly Open[];
	readonly props: readonly Prop[];
	readonly bridges: readonly Bridge[];
	readonly signs: readonly Sign[];
	readonly windowWall: WindowWall;
	/** Null only if no street suits it, which the grid's sizes make rare. */
	readonly highway: Highway | null;
	readonly gantries: readonly Gantry[];
	readonly awnings: readonly Awning[];
	/** Terraces, ramps, cuts and the tram (#297): only with the Options toggle on (levels.ts). */
	readonly levels?: Levels;
}

/**
 * Pastels and creams off the reference stills (Reference/city-exteriors):
 * lavender, periwinkle, cream, peach, mint, powder blue, ochre, salmon, the
 * pale greys and the off-white. Hex, so core stays engine-free.
 */
export const PALETTE = [
	'#bdb5ea',
	'#93a3e3',
	'#efe2c2',
	'#f1bd8f',
	'#b7e2cd',
	'#b9d3ec',
	'#e3b25e',
	'#eba6a9',
	'#d9d8cf',
	'#f2efe6',
	'#c9dfa3',
	'#a9b8c6'
] as const;

/** Invented shop names, kept short and of the period, and the White Dragon (Canon.md). */
export const SIGN_LABELS = [
	'CAFE',
	'BOOKS',
	'RADIO',
	'HOTEL',
	'FLOWERS',
	'BANK',
	'RECORDS',
	'BAKERY',
	'TAILOR',
	'CINEMA',
	'PHOTO',
	'NOODLES',
	'DELI',
	'TOYS',
	'SHOES',
	'PHARMACY',
	'DINER',
	'GAMES',
	'MARKET',
	'TV'
] as const;
export const WHITE_DRAGON = 'WHITE DRAGON';
export const SIGN_STYLES = 6;
/** Rooftop billboards: invented names, no real brands, no show logos. */
export const ROOF_LABELS = [
	'ORBIT',
	'STARLIGHT',
	'SKYWAY',
	'COMET',
	'METEOR',
	'HOTEL',
	'CINEMA'
] as const;
export const AWNING_STYLES = 5;
/** The glass of a corner lobby: the mint of the reference still's (PALETTE index). */
const LOBBY_GLASS = 4;

type Rnd = () => number;

const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

/** Street centres across one axis, perimeter to perimeter. */
function streetLines(
	rnd: Rnd,
	from: number,
	to: number,
	minBlock: number,
	maxBlock: number,
	width: () => number
): { at: number; width: number }[] {
	const lines = [{ at: from + PERIMETER / 2, width: PERIMETER }];
	let edge = from + PERIMETER;
	for (;;) {
		const w = width();
		const at = edge + range(rnd, minBlock, maxBlock) + w / 2;
		if (at + w / 2 + minBlock > to - PERIMETER) break;
		lines.push({ at, width: w });
		edge = at + w / 2;
	}
	lines.push({ at: to - PERIMETER / 2, width: PERIMETER });
	return lines;
}

function inset(r: Rect, by: number): Rect {
	return { x0: r.x0 + by, x1: r.x1 - by, z0: r.z0 + by, z1: r.z1 - by };
}

/** Splits a span into pieces no narrower than `min`, about `target` long, with gaps. */
function split(rnd: Rnd, a: number, b: number, min: number, target: number): [number, number][] {
	const len = b - a;
	const n = Math.max(1, Math.min(Math.floor(len / min), Math.round(len / target)));
	const cuts = [a];
	for (let i = 1; i < n; i++) cuts.push(a + (len * i) / n + range(rnd, -0.2, 0.2) * (len / n));
	cuts.push(b);
	const out: [number, number][] = [];
	for (let i = 0; i < n; i++) {
		const gap = i < n - 1 && rnd() < 0.5 ? range(rnd, 2, 5) : 0;
		out.push([cuts[i]!, cuts[i + 1]! - gap]);
	}
	return out;
}

const storeys = (h: number) => Math.max(1, Math.round(h / CITY.floor)) * CITY.floor;

/**
 * How tall a lot builds. The stills' downtown is mostly four to twelve
 * storeys, chunky rather than slender, with the odd tower; downtown (the
 * middle, the boulevard) rises highest.
 */
function heightAt(rnd: Rnd, x: number, z: number): number {
	const centre =
		1 - Math.min(1, Math.hypot(x / (CITY.x1 - CITY.x0), (z / (CITY.z1 - CITY.z0)) * 1.4) * 1.6);
	if (rnd() < 0.05 + 0.1 * centre) return storeys(range(rnd, 70, MAX_TOP - 30));
	return storeys(14 + 46 * rnd() ** 1.6 * (0.55 + 0.45 * centre));
}

function partOf(
	r: Rect,
	y0: number,
	y1: number,
	facade: Facade,
	color: number,
	extra: Partial<Pick<Part, 'shape' | 'shops' | 'slope' | 'chamfer' | 'flush'>> = {}
): Part {
	return {
		x0: r.x0,
		x1: r.x1,
		z0: r.z0,
		z1: r.z1,
		y0,
		y1,
		facade,
		color,
		shape: extra.shape ?? 'box',
		shops: extra.shops ?? false,
		...(extra.slope ? { slope: extra.slope } : {}),
		...(extra.chamfer ? { chamfer: extra.chamfer } : {}),
		...(extra.flush ? { flush: true } : {})
	};
}

const FACADES: readonly Facade[] = [
	'ribbon',
	'ribbon',
	'banded',
	'banded',
	'panel',
	'panel',
	'panel',
	'grid',
	'fins',
	'curtain'
];

function building(rnd: Rnd, lot: Rect, onStreet: boolean, corner = false): Building {
	const w = lot.x1 - lot.x0;
	const d = lot.z1 - lot.z0;
	const cx = (lot.x0 + lot.x1) / 2;
	const cz = (lot.z0 + lot.z1) / 2;
	const h = heightAt(rnd, cx, cz);
	const color = Math.floor(rnd() * PALETTE.length);
	const accent = (color + 1 + Math.floor(rnd() * (PALETTE.length - 1))) % PALETTE.length;
	const facade = pick(rnd, FACADES);
	const shops = onStreet && rnd() < 0.75;
	const parts: Part[] = [];
	let archetype: Archetype;
	const roll = rnd();
	const square = Math.min(w, d) / Math.max(w, d);
	if (corner && rnd() < 0.12 && square > 0.75 && Math.min(w, d) >= 20 && h <= 100) {
		// The round glass lobby of city_street_3.jpg: two storeys of glass drum on
		// the corner, the block standing over it and overhanging its curve.
		archetype = 'lobby';
		const glass = CITY.floor * 2;
		parts.push(partOf(lot, 0, glass, 'curtain', LOBBY_GLASS, { shape: 'cylinder', flush: true }));
		parts.push(partOf(lot, glass, Math.max(h, glass + 12), facade, color));
	} else if (roll < 0.1 && square > 0.7 && Math.min(w, d) >= 22 && h <= 100) {
		archetype = 'round';
		const base = Math.min(h, storeys(range(rnd, 8, 16)));
		parts.push(partOf(lot, 0, base, 'plain', accent, { shops }));
		const s = Math.min(w, d) * range(rnd, 0.72, 0.9);
		const core = {
			x0: cx - s / 2,
			x1: cx + s / 2,
			z0: cz - s / 2,
			z1: cz + s / 2
		};
		parts.push(partOf(core, base, Math.max(base + 8, h), 'curtain', color, { shape: 'cylinder' }));
	} else if (roll < 0.32 && h >= 36 && Math.min(w, d) >= 30) {
		archetype = 'podium';
		const base = storeys(range(rnd, 8, 16));
		parts.push(partOf(lot, 0, base, rnd() < 0.5 ? 'plain' : 'ribbon', accent, { shops }));
		const m = range(rnd, 4, Math.min(w, d) * 0.25);
		parts.push(partOf(inset(lot, m), base, h, facade, color));
	} else if (roll < 0.55 && h >= 28 && Math.min(w, d) >= 24) {
		archetype = 'stepped';
		const tiers = h > 70 && Math.min(w, d) > 34 ? 3 : 2;
		let r = lot;
		let y = 0;
		for (let t = 0; t < tiers; t++) {
			const top = t === tiers - 1 ? h : storeys(y + (h - y) * range(rnd, 0.45, 0.7));
			parts.push(partOf(r, y, top, facade, t % 2 ? accent : color, { shops: t === 0 && shops }));
			y = top;
			const m = Math.min((r.x1 - r.x0) * 0.18, (r.z1 - r.z0) * 0.18, range(rnd, 3, 8));
			// Step in on two sides only, now and then: a corner tower.
			r = rnd() < 0.5 ? inset(r, m) : { x0: r.x0 + m * 2, x1: r.x1, z0: r.z0, z1: r.z1 - m * 2 };
		}
	} else if (roll < 0.66 && Math.min(w, d) >= 20) {
		archetype = 'chamfer';
		const cut = Math.min(w, d) * range(rnd, 0.12, 0.25);
		parts.push(partOf(lot, 0, h, facade, color, { shape: 'chamfer', shops, chamfer: cut }));
	} else if (roll < 0.76 && h <= 90) {
		archetype = 'wedge';
		const side = pick(rnd, ['x0', 'x1', 'z0', 'z1'] as const);
		const run = side[0] === 'x' ? w : d;
		const drop = Math.min(h * 0.4, run * range(rnd, 0.3, 0.6));
		parts.push(
			partOf(lot, 0, h, rnd() < 0.5 ? 'curtain' : facade, color, {
				shape: 'wedge',
				shops,
				slope: { side, drop }
			})
		);
	} else {
		archetype = 'block';
		parts.push(partOf(lot, 0, h, facade, color, { shops }));
		// A crown on some: a plant room or a narrower top storey.
		if (rnd() < 0.3 && Math.min(w, d) > 20) {
			const m = Math.min(w, d) * range(rnd, 0.15, 0.3);
			parts.push(partOf(inset(lot, m), h, h + storeys(range(rnd, 4, 9)), 'plain', accent));
		}
	}
	const sloped = archetype === 'wedge';
	const roofRoll = rnd();
	const roof: Roof = sloped
		? 'bare'
		: archetype === 'round'
			? roofRoll < 0.4
				? 'pad'
				: roofRoll < 0.75
					? 'dome'
					: 'plant'
			: roofRoll < 0.44
				? 'plant'
				: roofRoll < 0.6
					? 'glass'
					: roofRoll < 0.74
						? 'garden'
						: roofRoll < 0.82
							? 'pad'
							: roofRoll < 0.9
								? 'dome'
								: 'bare';
	const rimmed = !sloped && archetype !== 'round' && parts.at(-1)!.shape !== 'chamfer';
	return { lot, archetype, roof, parts, parapet: rimmed && rnd() < 0.55 };
}

/**
 * Spends the draws the roofs' old dressing took from the layout's stream
 * (#337), and keeps nothing: the roofs are dressed by roofs.ts from their own
 * generator now, but every street, sign, bridge and car after a roof was laid
 * out from what this left in the stream, and the tuned seeds (and the
 * street-level baselines) depend on them staying where they were. Retire it
 * with the next deliberate reshuffle of the city.
 */
function spendRoofDraws(rnd: Rnd, b: Building) {
	const props: Prop[] = [];
	const top = b.parts.at(-1)!;
	if (top.shape === 'wedge') return;
	const y = top.y1;
	const room = Math.min(MAX_TOP - y, 12);
	const margin = Math.max(2.5, top.chamfer ?? 0);
	const w = top.x1 - top.x0 - margin * 2;
	const d = top.z1 - top.z0 - margin * 2;
	if (w < 4 || d < 4) return;
	const at = () => ({ x: top.x0 + margin + rnd() * w, z: top.z0 + margin + rnd() * d });
	const yaw = rnd() < 0.5 ? 0 : Math.PI / 2;
	const add = (kind: PropKind, size: number, height: number, color = 8) => {
		if (height * size > room) return;
		props.push({ kind, ...at(), y, yaw, size, height: height * size, color });
	};
	const area = w * d;
	switch (b.roof) {
		case 'plant': {
			const n = Math.min(10, 2 + Math.floor(area / 250));
			for (let i = 0; i < n; i++) add('ac', range(rnd, 0.8, 1.4), 2.4, 8);
			if (rnd() < 0.7) add('tank', range(rnd, 0.8, 1.3), 5.5, 11);
			if (rnd() < 0.5) add('vent', range(rnd, 0.8, 1.2), 1.6, 8);
			if (rnd() < 0.35) add('mast', range(rnd, 0.8, 1.4), 8, 9);
			break;
		}
		case 'glass': {
			const s = Math.min(w, d) * range(rnd, 0.3, 0.55);
			props.push({
				kind: 'skylight',
				x: (top.x0 + top.x1) / 2,
				z: (top.z0 + top.z1) / 2,
				y,
				yaw,
				size: s,
				height: Math.min(s * 0.45, room),
				color: 5
			});
			add('ac', 1, 2.4, 8);
			break;
		}
		case 'garden': {
			const n = Math.min(8, 1 + Math.floor(area / 200));
			for (let i = 0; i < n; i++) add('shrub', range(rnd, 0.8, 1.5), 3, 10);
			add('ac', 1, 2.4, 8);
			break;
		}
		case 'dome': {
			// A dome on a low drum, in the middle: sized in metres, like the skylight.
			const r = Math.min(Math.min(w, d) * range(rnd, 0.28, 0.4), 16, (room - 1.5) / 0.75);
			if (r < 3) break;
			props.push({
				kind: 'dome',
				x: (top.x0 + top.x1) / 2,
				z: (top.z0 + top.z1) / 2,
				y,
				yaw,
				size: r,
				height: 1.5 + r * 0.75,
				color: (top.color + 3) % PALETTE.length
			});
			if (rnd() < 0.5) add('ac', 1, 2.4, 8);
			break;
		}
		case 'pad':
			add('vent', 1, 1.6, 8);
			if (rnd() < 0.5) add('mast', 1, 8, 9);
			break;
		case 'bare':
			if (rnd() < 0.5) add('ac', 1, 2.4, 8);
			break;
	}
}

/** Kerb-side clutter along one side of one block: lamps, hydrant, trees, crates, cars. */
function frontage(
	rnd: Rnd,
	props: Prop[],
	along: 'x' | 'z',
	from: number,
	to: number,
	kerb: number,
	out: number,
	trees: boolean
) {
	// `kerb`: the kerb line; `out`: +1 if the street lies to +z/+x of it.
	const put = (kind: PropKind, s: number, off: number, extra: Partial<Prop> = {}) => {
		const c = kerb - out * off;
		const yaw = along === 'x' ? 0 : Math.PI / 2;
		props.push({
			kind,
			x: along === 'x' ? s : c,
			z: along === 'x' ? c : s,
			y: 0,
			yaw,
			size: 1,
			height: 6,
			color: 9,
			...extra
		});
	};
	const lampStep = range(rnd, 26, 34);
	for (let s = from + 6; s < to - 4; s += lampStep) put('lamp', s, 1.2, { height: 7.5 });
	if (rnd() < 0.8) put('hydrant', range(rnd, from + 4, to - 4), 1.6, { height: 1 });
	if (trees)
		for (let s = from + 12; s < to - 8; s += 18)
			put('tree', s, 2.6, { height: 9, size: range(rnd, 0.85, 1.2) });
	// Dropped in a rush: crates and canisters in heaps against the shopfronts.
	const heaps = Math.floor(rnd() * 3);
	for (let h = 0; h < heaps; h++) {
		const s = range(rnd, from + 3, to - 3);
		const n = 1 + Math.floor(rnd() * 4);
		for (let i = 0; i < n; i++) {
			const kind: PropKind = rnd() < 0.55 ? 'crate' : 'canister';
			put(kind, s + range(rnd, -2.5, 2.5), SIDEWALK - range(rnd, 0.8, 2), {
				yaw: rnd() * Math.PI,
				size: range(rnd, 0.8, 1.3),
				height: kind === 'crate' ? 1.4 : 1.3,
				color: Math.floor(rnd() * PALETTE.length)
			});
		}
	}
	if (rnd() < 0.25) put('bench', range(rnd, from + 5, to - 5), SIDEWALK - 1, { height: 1 });
}

/** Abandoned cars along one street, stopped where their drivers left them. */
function cars(rnd: Rnd, props: Prop[], s: Street) {
	const lanes = s.width - s.median;
	const half = s.median / 2;
	const len = s.to - s.from;
	const n = Math.floor((len / 70) * range(rnd, 0.5, 1.3));
	for (let i = 0; i < n; i++) {
		const along = range(rnd, s.from + 20, s.to - 20);
		const side = rnd() < 0.5 ? -1 : 1;
		const offset = side * (half + range(rnd, 2, lanes / 2 - 2.5));
		const heading = (side > 0 ? 0 : Math.PI) + range(rnd, -0.45, 0.45);
		const shape = rnd();
		const kind: PropKind = shape < 0.6 ? 'car' : shape < 0.85 ? 'sedan' : 'van';
		props.push({
			kind,
			x: s.axis === 'x' ? along : s.at + offset,
			z: s.axis === 'x' ? s.at + offset : along,
			y: 0,
			yaw: (s.axis === 'x' ? Math.PI / 2 : 0) + heading,
			size: 1,
			height: kind === 'van' ? 2.5 : kind === 'sedan' ? 1.3 : 1.6,
			color: Math.floor(rnd() * PALETTE.length)
		});
	}
}

export function cityLayout(seed: number): CityLayout {
	const rnd = seeded(seed);
	const blockEnd = CITY.x1 - CITY.esplanade;
	// Along x: the long blocks; across: shorter ones, and the boulevard nearest the middle.
	const zLines = streetLines(rnd, CITY.z0, CITY.z1, 70, 120, () => (rnd() < 0.3 ? AVENUE : STREET));
	const mid = zLines
		.slice(1, -1)
		.reduce((best, l) => (Math.abs(l.at) < Math.abs(best.at) ? l : best), zLines[1]!);
	mid.width = BOULEVARD;
	const xLines = streetLines(rnd, CITY.x0, blockEnd, 90, 170, () =>
		rnd() < 0.25 ? AVENUE : STREET
	);
	const streets: Street[] = [
		...zLines.map((l) => ({
			axis: 'x' as const,
			at: l.at,
			width: l.width,
			median: l === mid ? MEDIAN : 0,
			from: CITY.x0,
			to: blockEnd
		})),
		...xLines.map((l) => ({
			axis: 'z' as const,
			at: l.at,
			width: l.width,
			median: 0,
			from: CITY.z0,
			to: CITY.z1
		}))
	];
	const road = highway(rnd, zLines, xLines, mid);
	const underDeck = (r: Rect) => !!road && road.spans.some((s) => hitsSpan(s, road.width + 6, r));

	const buildings: Building[] = [];
	const open: Open[] = [];
	const props: Prop[] = [];
	const signs: Sign[] = [];
	const awnings: Awning[] = [];
	const roofMemory: RoofMemory = [];
	for (let i = 0; i + 1 < xLines.length; i++) {
		for (let j = 0; j + 1 < zLines.length; j++) {
			const block: Rect = {
				x0: xLines[i]!.at + xLines[i]!.width / 2,
				x1: xLines[i + 1]!.at - xLines[i + 1]!.width / 2,
				z0: zLines[j]!.at + zLines[j]!.width / 2,
				z1: zLines[j + 1]!.at - zLines[j + 1]!.width / 2
			};
			// Sidewalk dressing on all four sides.
			const leafy = rnd() < 0.45;
			frontage(rnd, props, 'x', block.x0, block.x1, block.z0, -1, leafy);
			frontage(rnd, props, 'x', block.x0, block.x1, block.z1, 1, leafy);
			frontage(rnd, props, 'z', block.z0, block.z1, block.x0, -1, false);
			frontage(rnd, props, 'z', block.z0, block.z1, block.x1, 1, false);
			const ground = inset(block, SIDEWALK);
			const kind = rnd();
			if (kind < 0.06) {
				open.push({ ...ground, kind: 'park' });
				for (let t = 0; t < 14; t++) {
					props.push({
						kind: 'tree',
						x: range(rnd, ground.x0 + 4, ground.x1 - 4),
						z: range(rnd, ground.z0 + 4, ground.z1 - 4),
						y: 0,
						yaw: rnd() * 6.28,
						size: range(rnd, 0.9, 1.5),
						height: 13,
						color: 10
					});
				}
				continue;
			}
			if (kind < 0.09) {
				open.push({ ...ground, kind: 'plaza' });
				for (let t = 0; t < 6; t++) {
					props.push({
						kind: 'planter',
						x: range(rnd, ground.x0 + 5, ground.x1 - 5),
						z: range(rnd, ground.z0 + 5, ground.z1 - 5),
						y: 0,
						yaw: 0,
						size: range(rnd, 1, 1.6),
						height: 9,
						color: 2
					});
				}
				continue;
			}
			// Lots: split along x, then across z when the block is deep.
			const deep = ground.z1 - ground.z0 > 64;
			const rows: [number, number][] = deep
				? split(rnd, ground.z0, ground.z1, 26, (ground.z1 - ground.z0) / 2)
				: [[ground.z0, ground.z1]];
			for (const [z0, z1] of rows) {
				for (const [x0, x1] of split(rnd, ground.x0, ground.x1, 20, range(rnd, 28, 55))) {
					const lot = { x0, x1, z0, z1 };
					// The highway's curve sweeps over a corner block: nothing builds under it.
					if (underDeck(lot)) continue;
					const corner =
						(x0 <= ground.x0 + 0.01 || x1 >= ground.x1 - 0.01) &&
						(z0 <= ground.z0 + 0.01 || z1 >= ground.z1 - 0.01);
					const b = building(rnd, lot, true, corner);
					buildings.push(b);
					spendRoofDraws(rnd, b);
					props.push(
						...roofDressing(seed, buildings.length - 1, b, MAX_TOP, roofMemory, PALETTE.length)
					);
					if (b.parts[0]!.shops) shopSigns(rnd, b, buildings.length - 1, ground, signs, awnings);
					if (rnd() < 0.12) roofSign(rnd, b, ground, signs);
				}
			}
		}
	}
	// Every street gets its abandoned cars; the boulevard's median its trees.
	for (const s of streets) {
		cars(rnd, props, s);
		if (s.median > 0) {
			for (let x = s.from + 8; x < s.to - 8; x += 14) {
				props.push({
					kind: 'tree',
					x,
					z: s.at,
					y: 0,
					yaw: rnd() * 6.28,
					size: range(rnd, 0.9, 1.2),
					height: 10,
					color: 10
				});
			}
		}
	}
	// The esplanade by the window: planters and benches to stand and watch from.
	for (let z = CITY.z0 + 40; z < CITY.z1 - 40; z += 46) {
		props.push({
			kind: 'planter',
			x: blockEnd + 40,
			z,
			y: 0,
			yaw: 0,
			size: 1.3,
			height: 9,
			color: 2
		});
		props.push({
			kind: 'bench',
			x: CITY.x1 - 18,
			z: z + 20,
			y: 0,
			yaw: Math.PI / 2,
			size: 1,
			height: 1,
			color: 9
		});
		props.push({
			kind: 'lamp',
			x: CITY.x1 - 10,
			z: z + 8,
			y: 0,
			yaw: Math.PI / 2,
			size: 1,
			height: 7.5,
			color: 9
		});
	}
	// The White Dragon (Canon.md): Minmei's family restaurant, on the boulevard.
	const onBoulevard = signs
		.map((s, i) => ({ s, i }))
		.filter(({ s }) => !s.roof && Math.abs(Math.abs(s.z - mid.at) - mid.width / 2 - SIDEWALK) < 2);
	const dragon = onBoulevard.length ? onBoulevard[Math.floor(onBoulevard.length * 0.4)]!.i : 0;
	if (signs[dragon]) signs[dragon] = { ...signs[dragon], label: WHITE_DRAGON, style: 0 };

	signals(zLines, xLines, props);
	const gantries = signalGantries(
		streets,
		streets.find((s) => s.median > 0)!
	).filter((g) => !underDeck(g));
	// Clear the highway's columns of street clutter, and its deck of walkways.
	const clear = (p: Prop) =>
		p.y > 0 || !road || road.pylons.every((y) => Math.hypot(p.x - y.x, p.z - y.z) > 5);
	// Its double-height lobbies (#633), each building's own draw: nothing above moves.
	return withTallLobbies({
		seed,
		streets,
		buildings,
		open,
		props: props.filter(clear),
		bridges: bridges(rnd, buildings, streets).filter((b) => !underDeck(b)),
		signs,
		windowWall: windowWall(),
		highway: road,
		gantries,
		awnings
	});
}

const HIGHWAY = { width: 14, y: 27, depth: 2.4, radius: 70, piece: 48, pylonStep: 46 } as const;

/** Does a deck span, `width` wide, overlap an upright rectangle (seen from above)? */
export function hitsSpan(s: DeckSpan, width: number, r: Rect): boolean {
	const ax = Math.sin(s.yaw),
		az = Math.cos(s.yaw);
	const l = s.length / 2,
		w = width / 2;
	const corners: [number, number][] = [
		[s.x + ax * l + az * w, s.z + az * l - ax * w],
		[s.x + ax * l - az * w, s.z + az * l + ax * w],
		[s.x - ax * l - az * w, s.z - az * l + ax * w],
		[s.x - ax * l + az * w, s.z - az * l - ax * w]
	];
	const rect: [number, number][] = [
		[r.x0, r.z0],
		[r.x1, r.z0],
		[r.x1, r.z1],
		[r.x0, r.z1]
	];
	// Separating axes: the rectangle's two, then the span's two.
	for (const [nx, nz] of [
		[1, 0],
		[0, 1],
		[ax, az],
		[az, -ax]
	] as const) {
		const p = corners.map(([x, z]) => x * nx + z * nz);
		const q = rect.map(([x, z]) => x * nx + z * nz);
		if (Math.max(...p) <= Math.min(...q) || Math.max(...q) <= Math.min(...p)) return false;
	}
	return true;
}

/**
 * The elevated highway of inside_sdf_1_11_large.jpg (#243): in through the
 * hold's -x wall over one street, a curve over the corner block where it meets
 * a cross street, then down that street over the boulevard to the far long
 * wall. Its deck clears a fighter flying the street at 16 m and a Guardian.
 */
function highway(
	rnd: Rnd,
	along: readonly { at: number; width: number }[],
	across: readonly { at: number; width: number }[],
	mid: { at: number }
): Highway | null {
	const { width, radius: R, piece, pylonStep } = HIGHWAY;
	const posts = pilasters();
	const runs = along.slice(1, -1).filter((l) => l !== mid && Math.abs(l.at - mid.at) > 100);
	const turns = across
		.slice(2, -2)
		.filter(
			(l) =>
				l.at - R > CITY.x0 + 250 &&
				posts.every((x) => Math.abs(x - l.at) > PILASTER.half + width / 2 + 4)
		);
	if (!runs.length || !turns.length) return null;
	const S = pick(rnd, runs);
	const T = pick(rnd, turns);
	// Toward the boulevard and over it, to the long wall beyond.
	const dir = S.at < mid.at ? 1 : -1;
	const spans: DeckSpan[] = [];
	const pylons: { x: number; z: number }[] = [];
	const inRoad = (
		x: number,
		z: number,
		lines: readonly { at: number; width: number }[],
		axis: 'x' | 'z'
	) => lines.some((l) => Math.abs((axis === 'x' ? x : z) - l.at) < l.width / 2 + 4);
	const straight = (ax: number, az: number, bx: number, bz: number) => {
		const len = Math.hypot(bx - ax, bz - az);
		const n = Math.max(1, Math.ceil(len / piece));
		const yaw = Math.atan2(bx - ax, bz - az);
		for (let i = 0; i < n; i++) {
			const t = (i + 0.5) / n;
			spans.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, yaw, length: len / n });
		}
		// Columns down the street's crown, never in a crossing, clear of the walls.
		for (let d = 30; d < len - 20; d += pylonStep) {
			const x = ax + ((bx - ax) * d) / len;
			const z = az + ((bz - az) * d) / len;
			const crossing = ax === bx ? inRoad(x, z, along, 'z') : inRoad(x, z, across, 'x');
			if (!crossing) pylons.push({ x, z });
		}
	};
	straight(CITY.x0, S.at, T.at - R, S.at);
	// The curve: about a centre on the corner block, from heading +x to heading along z.
	const cx = T.at - R,
		cz = S.at + dir * R;
	const n = 9;
	const step = Math.PI / 2 / n;
	const chord = 2 * (R + width / 2) * Math.sin(step / 2) + 0.4;
	for (let i = 0; i < n; i++) {
		const t = (i + 0.5) * step;
		const x = cx + R * Math.sin(t),
			z = cz - dir * R * Math.cos(t);
		spans.push({ x, z, yaw: Math.atan2(Math.cos(t), dir * Math.sin(t)), length: chord });
		if (i % 3 === 1) pylons.push({ x, z });
	}
	straight(T.at, cz, T.at, dir > 0 ? CITY.z1 : CITY.z0);
	return { width, y: HIGHWAY.y, depth: HIGHWAY.depth, spans, pylons };
}

const GANTRY = { y0: 24, y1: 25.4, half: 0.6, back: 10, out: 2.5 } as const;

/**
 * Signal gantries over the boulevard (city_street_3.jpg has one in frame), one
 * at every crossing. At the mecha's scale the streets are twice
 * a real one's, and so is the beam: a Guardian walks under it, and so does a
 * fighter flying the street at 16 m.
 */
function signalGantries(streets: readonly Street[], b: Street): Gantry[] {
	const out: Gantry[] = [];
	const z0 = b.at - b.width / 2 - GANTRY.out,
		z1 = b.at + b.width / 2 + GANTRY.out;
	streets
		.filter((s) => s.axis === 'z')
		.forEach((c, i) => {
			// One a crossing, on alternate sides: two would roof the boulevard over.
			const side = i % 2 ? 1 : -1;
			const x = c.at + side * (c.width / 2 + GANTRY.back);
			if (x < b.from + 20 || x > b.to - 5) return;
			out.push({
				x0: x - GANTRY.half,
				x1: x + GANTRY.half,
				z0,
				z1,
				y0: GANTRY.y0,
				y1: GANTRY.y1,
				posts: [z0 + GANTRY.half, b.at, z1 - GANTRY.half],
				facing: side
			});
		});
	return out;
}

/** Traffic lights on two opposite corners of every crossing inside the perimeter. */
function signals(
	along: readonly { at: number; width: number }[],
	across: readonly { at: number; width: number }[],
	props: Prop[]
) {
	for (const a of along.slice(1, -1))
		for (const c of across.slice(1, -1))
			for (const s of [-1, 1]) {
				props.push({
					kind: 'signal',
					x: c.at + s * (c.width / 2 + 1.2),
					z: a.at + s * (a.width / 2 + 1.2),
					y: 0,
					// The arm reaches out over the street along x.
					yaw: s > 0 ? Math.PI : 0,
					size: 1,
					height: 6.5,
					color: 9
				});
			}
}

/** A sign over the shopfronts on each side of the lot that faces a street. */
function shopSigns(
	rnd: Rnd,
	b: Building,
	building: number,
	ground: Rect,
	signs: Sign[],
	awnings: Awning[]
) {
	const base = b.parts[0]!;
	const sides: { yaw: number; x: number; z: number; span: number }[] = [];
	const cx = (base.x0 + base.x1) / 2;
	const cz = (base.z0 + base.z1) / 2;
	if (base.z0 <= ground.z0 + 0.01)
		sides.push({ yaw: Math.PI, x: cx, z: base.z0, span: base.x1 - base.x0 });
	if (base.z1 >= ground.z1 - 0.01)
		sides.push({ yaw: 0, x: cx, z: base.z1, span: base.x1 - base.x0 });
	if (base.x0 <= ground.x0 + 0.01)
		sides.push({ yaw: -Math.PI / 2, x: base.x0, z: cz, span: base.z1 - base.z0 });
	if (base.x1 >= ground.x1 - 0.01)
		sides.push({ yaw: Math.PI / 2, x: base.x1, z: cz, span: base.z1 - base.z0 });
	for (const s of sides) {
		// A striped awning over the shop windows, now and then (inside_sdf_1_4_large.jpg).
		if (rnd() < 0.22) {
			const width = Math.min(s.span * range(rnd, 0.35, 0.6), 16);
			const shift = range(rnd, -0.3, 0.3) * (s.span - width);
			awnings.push({
				x: s.x + Math.cos(s.yaw) * shift,
				z: s.z - Math.sin(s.yaw) * shift,
				yaw: s.yaw,
				width,
				depth: range(rnd, 1.8, 2.8),
				y: 4.2,
				drop: 0.9,
				style: Math.floor(rnd() * AWNING_STYLES)
			});
		}
		if (rnd() < 0.3) continue;
		const width = Math.min(s.span * range(rnd, 0.4, 0.7), 22);
		const shift = range(rnd, -0.25, 0.25) * (s.span - width);
		const ax = Math.cos(s.yaw);
		const az = -Math.sin(s.yaw);
		signs.push({
			x: s.x + ax * shift,
			z: s.z + az * shift,
			y: range(rnd, 4.6, 5.4),
			yaw: s.yaw,
			width,
			height: range(rnd, 1.6, 2.6),
			label: pick(rnd, SIGN_LABELS),
			style: 1 + Math.floor(rnd() * (SIGN_STYLES - 1)),
			building
		});
	}
}

/** A billboard on legs at a flat roof's street edge, facing the street. */
function roofSign(rnd: Rnd, b: Building, ground: Rect, signs: Sign[]) {
	const top = b.parts.at(-1)!;
	if (top.shape !== 'box' || b.roof === 'pad' || b.roof === 'glass') return;
	const base = b.parts[0]!;
	const sides: { yaw: number; x: number; z: number; span: number }[] = [];
	const cx = (top.x0 + top.x1) / 2,
		cz = (top.z0 + top.z1) / 2;
	const back = 1.5;
	if (base.z0 <= ground.z0 + 0.01)
		sides.push({ yaw: Math.PI, x: cx, z: top.z0 + back, span: top.x1 - top.x0 });
	if (base.z1 >= ground.z1 - 0.01)
		sides.push({ yaw: 0, x: cx, z: top.z1 - back, span: top.x1 - top.x0 });
	if (base.x0 <= ground.x0 + 0.01)
		sides.push({ yaw: -Math.PI / 2, x: top.x0 + back, z: cz, span: top.z1 - top.z0 });
	if (base.x1 >= ground.x1 - 0.01)
		sides.push({ yaw: Math.PI / 2, x: top.x1 - back, z: cz, span: top.z1 - top.z0 });
	if (!sides.length) return;
	const s = pick(rnd, sides);
	const width = Math.min(s.span * range(rnd, 0.5, 0.75), 20);
	const height = width * 0.28;
	const y = top.y1 + 2.5;
	if (width < 8 || y + height > MAX_TOP) return;
	// Back from the edge, its lettering on the street side: the board's front faces out.
	signs.push({
		x: s.x - Math.sin(s.yaw) * SIGN_BACK,
		z: s.z - Math.cos(s.yaw) * SIGN_BACK,
		y,
		yaw: s.yaw,
		width,
		height,
		label: pick(rnd, ROOF_LABELS),
		style: 1 + Math.floor(rnd() * (SIGN_STYLES - 1)),
		roof: true
	});
}
/** How far a roof sign's board stands in from where it is measured. */
const SIGN_BACK = 0.5;

/** Walkways across the narrower streets, where two buildings face each other tall enough. */
function bridges(rnd: Rnd, buildings: readonly Building[], streets: readonly Street[]): Bridge[] {
	const out: Bridge[] = [];
	const minHeight = 24;
	for (const s of streets) {
		if (s.median > 0 || s.width > AVENUE) continue;
		const edgeA = s.at - s.width / 2 - SIDEWALK;
		const edgeB = s.at + s.width / 2 + SIDEWALK;
		const lo = s.axis === 'x' ? 'z1' : 'x1';
		const hi = s.axis === 'x' ? 'z0' : 'x0';
		const a0 = s.axis === 'x' ? 'x0' : 'z0';
		const a1 = s.axis === 'x' ? 'x1' : 'z1';
		const sideA = buildings.filter((b) => Math.abs(b.parts[0]![lo] - edgeA) < 0.01);
		const sideB = buildings.filter((b) => Math.abs(b.parts[0]![hi] - edgeB) < 0.01);
		for (const a of sideA) {
			if (rnd() > 0.2) continue;
			const pa = a.parts[0]!;
			const b = sideB.find(
				(c) => Math.min(c.parts[0]![a1], pa[a1]) - Math.max(c.parts[0]![a0], pa[a0]) > 10
			);
			if (!b || b.parts[0]!.y1 < minHeight || pa.y1 < minHeight) continue;
			const pb = b.parts[0]!;
			const mid = (Math.max(pa[a0], pb[a0]) + Math.min(pa[a1], pb[a1])) / 2;
			const y = storeys(range(rnd, 16, Math.min(pa.y1, pb.y1, 32) - 3));
			const half = 3;
			out.push(
				s.axis === 'x'
					? { axis: 'z', x0: mid - half, x1: mid + half, z0: pa.z1, z1: pb.z0, y }
					: { axis: 'x', x0: pa.x1, x1: pb.x0, z0: mid - half, z1: mid + half, y }
			);
		}
	}
	return out;
}

function windowWall(): WindowWall {
	const columns: number[] = [];
	for (let z = CITY.z0 + 70; z < CITY.z1 - 20; z += 70) columns.push(z);
	const rows: number[] = [];
	for (let y = 90; y < CITY.ceiling - 20; y += 85) rows.push(y);
	return { x: CITY.x1, sill: 14, columns, rows };
}
