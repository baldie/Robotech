// The rooftop plant (#1215, the city upgrade's slice N6, standard since David's
// verdict on #1252): the roofs' duct runs, turbine vents and cabinets as the
// Utilities & Grime pack's pieces (the sealed `roofplant` kit), where the roof
// recipes (core/city/roofs) put boxes in the tile mesh.
//
// Each piece stands inside the box of the roof prop it replaces, which keeps its
// place in the layout, its collision and its owner: nothing else in the city
// moves, and the world's boxes are the same either way. The shell is built
// without the replaced props (`withoutReplaced`), and render/city/roofPlantView
// instances the pieces, near the eye only; past `reachOf` the long and the tall
// ones are boxes (`PLANT_BOXES`, budget.ts ITEM_STAND_INS) out to PLANT_FAR.
//
//  - A duct (`size` x 10 m along its x): a duct run, its straights stretched to
//    fill it, coming up out of the roof or closed by a grille at one end, and
//    at the other a turbine vent on an elbow, a grille or a louvred intake; or,
//    one in five, an L pipe on stands, out of the roof at one end, capped or back
//    down at the other. A pipe is round, so its elbows can turn down.
//  - A chiller: one in two, a row of power cabinets, backs in line.
//  - A vent: a turbine vent.
//
// Every piece's choice is drawn on its own stream (seed * 37 + 1215), one draw
// per prop whatever it is, so no other roof moves. A piece goes with the
// building whose roof it stands on (core/city/ruin ownersOf, #454).
//
// Engine-free: the placements only.
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import type { ItemRef, RoofPlantItem } from './kits';
import type { CityLayout, Prop, PropKind } from './layout';
import { ROOF_DIMS } from './roofs';
import { ownersOf } from './ruin';

/** The roof props the plant replaces. */
export const PLANT_KINDS = ['duct', 'chiller', 'vent'] as const;
export type PlantKind = (typeof PLANT_KINDS)[number];

/**
 * The plant kinds a low-power device leaves off, as the shell does
 * (render/city/build LOW_POWER_SKIPS: the duct and vent are its finer roof
 * dressing). The chiller's cabinets stay, as its box did.
 */
export const PLANT_LOW_POWER_SKIPS: ReadonlySet<PlantKind> = new Set(['duct', 'vent']);

/**
 * Each piece's bounds in its own frame, as the pack made it (metres; y up).
 * The pack's frame, not the drawn one: `drawnExtent` mirrors it (#1332).
 */
export const PLANT_EXTENT: Readonly<
	Record<RoofPlantItem, { readonly min: readonly number[]; readonly max: readonly number[] }>
> = {
	'duct-2': { min: [0, -0.175, -0.275], max: [2, 0.175, 0.275] },
	'duct-up': { min: [-0.016, -0.175, -0.275], max: [0.675, 0.516, 0.275] },
	'duct-end': { min: [0, -0.18, -0.28], max: [0.255, 0.18, 0.28] },
	louvre: { min: [-0.52, -0.015, -0.038], max: [0.52, 0.765, 0.08] },
	ventilator: { min: [-0.25, 0, -0.25], max: [0.25, 0.72, 0.25] },
	transformer: { min: [-0.66, 0, -0.36], max: [0.66, 1.56, 0.36] },
	cabinet: { min: [-0.265, 0, 0], max: [0.25, 0.7, 0.245] },
	'pipe-2': { min: [0, -0.255, -0.255], max: [2, 0.255, 0.255] },
	'pipe-elbow': { min: [0, -0.255, -0.5], max: [0.755, 0.255, 0.255] },
	'pipe-stand': { min: [-0.15, -0.5, -0.26], max: [0.15, 0.214, 0.26] },
	'pipe-cap': { min: [0, -0.255, -0.255], max: [0.175, 0.255, 0.255] }
};

/**
 * The boxes drawn past the plant's reach (#1215): each item's own bounds, in
 * its own colour. `closed` for the raised ones, seen from below too.
 */
export const PLANT_BOXES = {
	'roofplant/duct-2.far': { of: 'duct-2', colour: [0.66, 0.68, 0.7], closed: false },
	'roofplant/pipe-2.far': { of: 'pipe-2', colour: [0.43, 0.49, 0.55], closed: false },
	'roofplant/ventilator.far': { of: 'ventilator', colour: [0.66, 0.68, 0.7], closed: false },
	'roofplant/transformer.far': { of: 'transformer', colour: [0.33, 0.45, 0.37], closed: false },
	'roofplant/cabinet.far': { of: 'cabinet', colour: [0.62, 0.64, 0.64], closed: false }
} as const satisfies Partial<
	Record<ItemRef, { of: RoofPlantItem; colour: readonly [number, number, number]; closed: boolean }>
>;
export type PlantBox = keyof typeof PLANT_BOXES;

/**
 * A piece's bounds as drawn, in Babylon's frame (#1332): the pack's x negated,
 * as render/city/kitView draws every kit item. What a placement's own frame
 * holds of it on screen.
 */
export function drawnExtent(item: RoofPlantItem): {
	readonly min: readonly number[];
	readonly max: readonly number[];
} {
	const { min, max } = PLANT_EXTENT[item];
	return { min: [-max[0]!, min[1]!, min[2]!], max: [-min[0]!, max[1]!, max[2]!] };
}

/** A far box's geometry: positions (y up, Babylon's frame) and indices, faces wound outward; no floor unless closed. */
export function plantBoxGeometry(item: PlantBox): { positions: number[]; indices: number[] } {
	const { of, closed } = PLANT_BOXES[item];
	// Over the near piece as it is drawn: its pack bounds mirrored in x.
	const { min, max } = drawnExtent(of);
	const [x0, y0, z0] = min as [number, number, number];
	const [x1, y1, z1] = max as [number, number, number];
	const positions: number[] = [];
	const indices: number[] = [];
	const quad = (a: number[], b: number[], c: number[], d: number[]) => {
		const k = positions.length / 3;
		positions.push(...a, ...b, ...c, ...d);
		indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
	};
	quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // +z
	quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); // -z
	quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); // +x
	quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); // -x
	quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); // top
	if (closed) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // floor
	return { positions, indices };
}

/** How big each piece is drawn, per unit of its prop's `size`. */
export const PLANT_SCALE = {
	/** Ducts: 0.88 m wide and 0.56 m deep at size 1, inside the old box's 1 m by 0.9 m. */
	duct: 1.6,
	/** The turbine on a duct's elbow, per unit of the duct's scale: its top at the duct box's height. */
	turbine: 1.14,
	/** The louvred intake at a duct's end, per unit of size: a little bigger than the duct. */
	louvre: 0.85,
	/** L pipes: 0.71 m across at size 1. */
	pipe: 1.4,
	/** The cabinets: as tall as the chiller's box. */
	transformer: 1.2,
	cabinet: 2.6,
	/** A vent's turbine: as tall as its box. */
	vent: 2.2
} as const;

/** The share of ducts drawn as L pipes, and of chillers as cabinets. */
export const PIPE_SHARE = 0.2;
export const CABINET_SHARE = 0.5;

/** One piece on a roof. */
export interface PlantPiece {
	readonly placement: Placement;
	/** The building whose roof it stands on: it goes when that comes down. */
	readonly building: number;
	/** What it stands in for. */
	readonly kind: PlantKind;
	/** The layout prop (an index into `layout.props`). */
	readonly prop: number;
}

export interface RoofPlant {
	readonly pieces: readonly PlantPiece[];
	/** The props the pieces stand in for: the shell leaves them out. */
	readonly replaced: ReadonlySet<Prop>;
}

const isPlant = (kind: PropKind): kind is PlantKind =>
	(PLANT_KINDS as readonly string[]).includes(kind);

/** The item's ref. */
const ref = (item: RoofPlantItem): ItemRef => `roofplant/${item}`;

/** Every roof's plant pieces: the same for the same city. */
export function roofPlant(layout: CityLayout): RoofPlant {
	const rnd = seeded(layout.seed * 37 + 1215);
	const owners = ownersOf(layout);
	const pieces: PlantPiece[] = [];
	const replaced = new Set<Prop>();
	layout.props.forEach((p, index) => {
		// One draw a prop, whatever it is, so one roof's choice moves no other's.
		const draw = seeded(Math.floor(rnd() * 0x7fffffff));
		if (!isPlant(p.kind)) return;
		const building = owners.roof(p.x, p.y, p.z)[0];
		if (building === undefined) return;
		const made = plantOf(p, draw);
		if (!made.length) return;
		replaced.add(p);
		for (const placement of made)
			pieces.push({
				placement: { ...placement, prop: index },
				building,
				kind: p.kind,
				prop: index
			});
	});
	return { pieces, replaced };
}

/** The layout the shell is built from with the plant on: its replaced props left out. */
export function withoutReplaced(layout: CityLayout, plant: RoofPlant): CityLayout {
	if (!plant.replaced.size) return layout;
	return { ...layout, props: layout.props.filter((p) => !plant.replaced.has(p)) };
}

/** The pieces a device draws: low power leaves the ducts and vents off, as the shell does. */
export function plantFor(pieces: readonly PlantPiece[], lowPower: boolean): PlantPiece[] {
	return lowPower ? pieces.filter((p) => !PLANT_LOW_POWER_SKIPS.has(p.kind)) : [...pieces];
}

/** A piece in its prop's frame: along its x (`u`), across (`v`), up off the roof (`rise`). */
interface Local {
	readonly item: RoofPlantItem;
	readonly u: number;
	readonly v: number;
	readonly rise: number;
	/** Radians about +y in the prop's frame. */
	readonly yaw: number;
	readonly scale: number;
	readonly stretch?: number;
	readonly tip?: number;
}

/** One prop's pieces, in the world. */
function plantOf(p: Prop, rnd: () => number): Omit<Placement, 'prop'>[] {
	const s = p.size;
	let local: Local[] = [];
	if (p.kind === 'duct') local = rnd() < PIPE_SHARE ? pipeRun(s, rnd) : ductRun(s, rnd);
	else if (p.kind === 'chiller') {
		if (rnd() < CABINET_SHARE) local = cabinets(s, rnd);
	} else local = [{ item: 'ventilator', u: 0, v: 0, rise: 0, yaw: 0, scale: PLANT_SCALE.vent * s }];
	const c = Math.cos(p.yaw),
		sn = Math.sin(p.yaw);
	// Laid out above by the pack's frame (PLANT_EXTENT), but drawn in Babylon's,
	// the pack's x negated (render/city/kitView vertexData): each piece came out
	// mirrored about its own origin, the straights off the run behind its start,
	// the elbow's turbine over air (#1332). So the whole run is mirrored end for
	// end in its box (u and yaw negated), and every piece draws exactly where it
	// was laid, mirrored as a whole: a run is the same either way about.
	return local.map((l) => ({
		item: ref(l.item),
		x: p.x - c * l.u + sn * l.v,
		y: p.y,
		z: p.z + sn * l.u + c * l.v,
		yaw: p.yaw - l.yaw,
		scale: l.scale,
		...(l.stretch !== undefined && l.stretch !== 1 ? { stretch: l.stretch } : {}),
		...(l.tip ? { tip: l.tip } : {}),
		...(l.rise ? { rise: l.rise } : {})
	}));
}

/** How long a straight is drawn, as a share of the pack's: fewer pieces a run, the flanges still flanges. */
export const STRAIGHT_STRETCH = 1.4;

/**
 * Straights of `item` (2 m at scale 1, along +x from their origin) from `a` to
 * `b` in the prop's frame, each stretched alike to fill it exactly.
 */
function straights(
	item: 'duct-2' | 'pipe-2',
	a: number,
	b: number,
	k: number,
	rise: number
): Local[] {
	const step = 2 * k;
	const n = Math.max(1, Math.round((b - a) / (step * STRAIGHT_STRETCH)));
	const stretch = (b - a) / (n * step);
	const out: Local[] = [];
	for (let i = 0; i < n; i++)
		out.push({ item, u: a + i * step * stretch, v: 0, rise, yaw: 0, scale: k, stretch });
	return out;
}

/** A duct run the length of its box. */
function ductRun(s: number, rnd: () => number): Local[] {
	const k = PLANT_SCALE.duct * s;
	const half = ROOF_DIMS.duct.hx * s;
	const rise = -PLANT_EXTENT['duct-2'].min[1]! * k;
	const out: Local[] = [];
	// The start: up out of the roof (an elbow upside down), or a grille.
	let a: number;
	if (rnd() < 0.6) {
		// Turned to face back along the run, its outlet down through the roof plate.
		a = -half + PLANT_EXTENT['duct-up'].max[0]! * k;
		out.push({ item: 'duct-up', u: a, v: 0, rise, yaw: Math.PI, scale: k, tip: Math.PI });
	} else {
		a = -half + PLANT_EXTENT['duct-end'].max[0]! * k;
		out.push({ item: 'duct-end', u: a, v: 0, rise, yaw: Math.PI, scale: k });
	}
	// The end: a turbine on an elbow, a grille or a louvred intake.
	const end = rnd();
	let b: number;
	if (end < 0.5) {
		const kt = PLANT_SCALE.turbine * k;
		const t = PLANT_EXTENT.ventilator;
		// The elbow's outlet, 0.5 along and 0.5 up from where the run meets it.
		b = half - (0.5 * k + t.max[0]! * kt);
		out.push({ item: 'duct-up', u: b, v: 0, rise, yaw: 0, scale: k });
		out.push({ item: 'ventilator', u: b + 0.5 * k, v: 0, rise: rise + 0.5 * k, yaw: 0, scale: kt });
	} else if (end < 0.75) {
		b = half - PLANT_EXTENT['duct-end'].max[0]! * k;
		out.push({ item: 'duct-end', u: b, v: 0, rise, yaw: 0, scale: k });
	} else {
		// Its face along the run: the pack's louvre faces +z, a wall behind it.
		const kl = PLANT_SCALE.louvre * s;
		const l = PLANT_EXTENT.louvre;
		b = half - (l.max[2]! - l.min[2]!) * kl;
		out.push({
			item: 'louvre',
			u: b - l.min[2]! * kl,
			v: 0,
			rise: -l.min[1]! * kl,
			yaw: Math.PI / 2,
			scale: kl
		});
	}
	return [...out, ...straights('duct-2', a, b, k, rise)];
}

/** An L pipe the length of its box, on stands. */
function pipeRun(s: number, rnd: () => number): Local[] {
	const k = PLANT_SCALE.pipe * s;
	const half = ROOF_DIMS.duct.hx * s;
	// On its stands: the pack's stand puts the floor 0.5 under the pipe's centre.
	const rise = -PLANT_EXTENT['pipe-stand'].min[1]! * k;
	const elbow = PLANT_EXTENT['pipe-elbow'].max[0]! * k;
	const out: Local[] = [];
	// Up out of the roof: an elbow turned down, facing back along the run.
	const a = -half + elbow;
	out.push({ item: 'pipe-elbow', u: a, v: 0, rise, yaw: Math.PI, scale: k, tip: -Math.PI / 2 });
	let b: number;
	if (rnd() < 0.5) {
		b = half - PLANT_EXTENT['pipe-cap'].max[0]! * k;
		out.push({ item: 'pipe-cap', u: b, v: 0, rise, yaw: 0, scale: k });
	} else {
		b = half - elbow;
		out.push({ item: 'pipe-elbow', u: b, v: 0, rise, yaw: 0, scale: k, tip: -Math.PI / 2 });
	}
	const run = straights('pipe-2', a, b, k, rise);
	// A stand under every joint, or under the middle of a single length.
	const joints = run.length > 1 ? run.slice(1).map((r) => r.u) : [(a + b) / 2];
	for (const u of joints) out.push({ item: 'pipe-stand', u, v: 0, rise, yaw: 0, scale: k });
	return [...out, ...run];
}

/** A row of power cabinets where a chiller stood, their backs in line, fronts one way. */
function cabinets(s: number, rnd: () => number): Local[] {
	const kt = PLANT_SCALE.transformer * s;
	const kc = PLANT_SCALE.cabinet * s;
	const t = PLANT_EXTENT.transformer;
	const c = PLANT_EXTENT.cabinet;
	const rows: readonly (readonly ('transformer' | 'cabinet')[])[] = [
		['transformer', 'cabinet'],
		['cabinet', 'transformer', 'cabinet'],
		['transformer', 'transformer']
	];
	const row = rows[Math.floor(rnd() * rows.length)]!;
	const facing = rnd() < 0.5 ? 1 : -1;
	const gap = 0.15 * s;
	const width = (item: 'transformer' | 'cabinet') =>
		item === 'transformer' ? (t.max[0]! - t.min[0]!) * kt : (c.max[0]! - c.min[0]!) * kc;
	const total = row.reduce((n, item) => n + width(item), 0) + gap * (row.length - 1);
	// The backs on one line: the transformer's back.
	const back = t.min[2]! * kt;
	let u = -total / 2;
	const out: Local[] = [];
	for (const item of row) {
		const w = width(item);
		const mid = u + w / 2;
		if (item === 'transformer')
			out.push({ item, u: mid * facing, v: 0, rise: 0, yaw: facing > 0 ? 0 : Math.PI, scale: kt });
		else {
			const off = -(c.min[0]! + c.max[0]!) / 2;
			out.push({
				item,
				u: (mid + off * kc) * facing,
				v: (back - c.min[2]! * kc) * facing,
				rise: 0,
				yaw: facing > 0 ? 0 : Math.PI,
				scale: kc
			});
		}
		u += w + gap;
	}
	return out;
}
