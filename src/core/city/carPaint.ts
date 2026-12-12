// Car colours (#358): a body tint per parked car, on top of the packs' own paint.
//
// River City's cars (#1044) are found by their baked tint slot instead
// (`riverTags`): their body paint is the `body` slot, their lamps are lit.
//
// Engine-free. Three halves:
//  - which vertices are body paint (`bodyWeights`): found from the baked kits as
//    they stand, by the palette swatch a vertex samples (the packs paint with
//    palette textures) or, for the SUV, by its vertex colour. Glass, tyres,
//    lights and chrome are other swatches and are never touched. The far hull
//    (#340) is vertex-coloured: its body is the colour it was baked with.
//  - which tint a car wears (`carTint`): seeded by where it stands, so it is the
//    same every visit to the same city, and needs no draw from the dressing's
//    random streams (placements do not shift).
//  - the tint itself: a 2009 street, pastel-lifted like the kits (#242).
import { isCar, type ItemRef, type KitId } from './kits';
import { slotWeights, TINTED_SLOTS } from './slots';

/** One item's body paint, as the baked kit holds it. */
interface BodyPaint {
	/** The palette texture's size in texels, when the item has one. */
	readonly size?: number;
	/** Palette cells [x, y] (texels) whose swatch is body paint. */
	readonly cells?: readonly (readonly [number, number])[];
	/** Vertex colours (display RGB, 0-1) that are body paint: the SUV, the hulls. */
	readonly colours?: readonly (readonly [number, number, number])[];
}

const BODY: Readonly<Record<string, BodyPaint>> = {
	'car1/truck': { size: 256, cells: [[56, 247]] },
	'car1/truck.far': { colours: [[0.12, 0.3, 0.91]] },
	'car2/boxy': { size: 8, cells: [[1, 7]] },
	'car2/boxy.far': { colours: [[0.9, 0.9, 0.9]] },
	'car3/puma': { size: 8, cells: [[3, 4]] },
	'car3/puma.far': { colours: [[0.77, 0.41, 0.13]] },
	'car4/coupe': {
		size: 256,
		cells: [
			[7, 199],
			[152, 200]
		]
	},
	'car4/coupe.far': { colours: [[0.14, 0.78, 0.5]] },
	'suv/suv': { colours: [[0.66, 0.98, 0.16]] },
	'suv/suv.far': { colours: [[0.66, 0.98, 0.16]] }
};

/** How near a vertex colour must be, per channel, to count as the body's. */
const COLOUR_SLACK = 0.02;

/**
 * River City's cars (#1044): their body paint is baked as a tint slot
 * (core/city/slots `body`, tools/assets/eh98.ts), their lamps lit (vertex
 * alpha 0), so neither is looked up by colour. Every item of the kit but its
 * rubble: shut, with a door open, and the far hull (its body slotted too).
 */
const isRiverCar = (item: ItemRef): boolean => item.startsWith('rivercars/') && isCar(item);

/** The taxi keeps its yellow (#1044, the spec): its body takes no tint. */
const KEEPS_ITS_PAINT = (item: ItemRef): boolean => item.startsWith('rivercars/taxi');

export const isCarItem = (item: ItemRef): boolean => item in BODY || isRiverCar(item);

/**
 * A River City car's tags (#1044): 1 its body's slot (none on the taxi),
 * -1 a lamp (lit: alpha under a half), 0 the rest. `count` its vertices.
 */
function riverTags(
	item: ItemRef,
	colours: ArrayLike<number> | null | undefined,
	uv2: ArrayLike<number> | null | undefined,
	count: number
): Float32Array {
	const out = KEEPS_ITS_PAINT(item) ? new Float32Array(count) : slotWeights(uv2, count, ['body']);
	if (colours) for (let i = 0; i < count; i++) if ((colours[i * 4 + 3] ?? 1) < 0.5) out[i] = -1;
	return out;
}

/**
 * Car hazard lights (#807): each near car's own lamps, head, tail and
 * indicator, found as its body paint is: the palette cells or vertex colours
 * they are drawn with, read off the baked kits (tools/assets/carPaint.test).
 * A far hull (#340) has none: its lamps are not modelled.
 */
const LAMPS: Readonly<Record<string, BodyPaint>> = {
	'car1/truck': {
		size: 256,
		cells: [
			[72, 248],
			[39, 248]
		]
	},
	'car2/boxy': {
		size: 8,
		cells: [
			[4, 5],
			[3, 5]
		]
	},
	'car3/puma': {
		size: 8,
		cells: [
			[4, 5],
			[5, 5],
			[3, 5],
			[0, 4]
		]
	},
	'car4/coupe': {
		size: 256,
		cells: [
			[104, 199],
			[119, 200]
		]
	},
	'suv/suv': {
		colours: [
			[0.91, 0.88, 0.16],
			[0.89, 0.53, 0.22],
			[0.87, 0.12, 0.18]
		]
	}
};

/** 1 for each vertex that `paint` names, by its palette cell or its vertex colour, else 0. */
function tagged(
	paint: BodyPaint | undefined,
	uvs: ArrayLike<number> | null | undefined,
	colours: ArrayLike<number> | null | undefined
): Float32Array {
	const count = Math.floor((uvs?.length ?? colours?.length ?? 0) / (uvs ? 2 : 4));
	const out = new Float32Array(count);
	if (!paint) return out;
	for (let i = 0; i < count; i++) {
		if (paint.cells && paint.size && uvs) {
			const n = paint.size;
			const x = ((Math.floor(uvs[i * 2]! * n) % n) + n) % n;
			const y = ((Math.floor(uvs[i * 2 + 1]! * n) % n) + n) % n;
			if (paint.cells.some(([cx, cy]) => cx === x && cy === y)) {
				out[i] = 1;
				continue;
			}
		}
		if (paint.colours && colours) {
			const r = colours[i * 4]!,
				g = colours[i * 4 + 1]!,
				b = colours[i * 4 + 2]!;
			if (
				paint.colours.some(
					([cr, cg, cb]) =>
						Math.abs(r - cr) <= COLOUR_SLACK &&
						Math.abs(g - cg) <= COLOUR_SLACK &&
						Math.abs(b - cb) <= COLOUR_SLACK
				)
			)
				out[i] = 1;
		}
	}
	return out;
}

/**
 * 1 for each vertex of `item` that is body paint, else 0. `uvs` (2 a vertex)
 * and `colours` (4 a vertex) are the item's own, as baked.
 */
export function bodyWeights(
	item: ItemRef,
	uvs: ArrayLike<number> | null | undefined,
	colours: ArrayLike<number> | null | undefined
): Float32Array {
	return tagged(BODY[item], uvs, colours);
}

/** 1 for each vertex of `item` that is one of its lamps (#807), else 0. As `bodyWeights`. */
export function lampWeights(
	item: ItemRef,
	uvs: ArrayLike<number> | null | undefined,
	colours: ArrayLike<number> | null | undefined
): Float32Array {
	return tagged(LAMPS[item], uvs, colours);
}

/**
 * The prop shader's per-vertex `body` (render/city/propShader): 1 body paint,
 * -1 a lamp (#807), 0 anything else (glass, tyres, trim).
 */
export function carVertexTags(
	item: ItemRef,
	uvs: ArrayLike<number> | null | undefined,
	colours: ArrayLike<number> | null | undefined
): Float32Array {
	const out = bodyWeights(item, uvs, colours);
	const lamps = lampWeights(item, uvs, colours);
	for (let i = 0; i < out.length; i++) if (lamps[i]) out[i] = -1;
	return out;
}

/**
 * The prop shader's per-vertex `paint` (render/city/propShader SLOT_TINT) for
 * any item, or null when nothing of it takes a tint: a car's tags as
 * `carVertexTags` reads them off its paint; otherwise 1 on each vertex whose
 * baked slot (core/city/slots, `uv2`) is one its kit tints (TINTED_SLOTS).
 * `count` is the item's vertices.
 */
export function paintTags(
	item: ItemRef,
	uvs: ArrayLike<number> | null | undefined,
	colours: ArrayLike<number> | null | undefined,
	uv2: ArrayLike<number> | null | undefined,
	count: number
): Float32Array | null {
	if (isRiverCar(item)) return riverTags(item, colours, uv2, count);
	if (isCarItem(item)) return carVertexTags(item, uvs, colours);
	const tinted = TINTED_SLOTS[item.split('/')[0] as KitId];
	if (!uv2 || !tinted?.length) return null;
	return slotWeights(uv2, count, tinted);
}

/** Whether `item` draws with a per-instance tint: a car, or a kit with tinted slots. */
export const isPaintedItem = (item: ItemRef): boolean =>
	isCarItem(item) || !!TINTED_SLOTS[item.split('/')[0] as KitId]?.length;

/** A 2009 street's paint: shares in whole numbers, then the colour (display RGB, before the lift). */
export const PAINTS: readonly {
	readonly name: string;
	readonly weight: number;
	readonly rgb: readonly [number, number, number];
}[] = [
	{ name: 'white', weight: 22, rgb: [0.93, 0.93, 0.94] },
	{ name: 'silver', weight: 18, rgb: [0.72, 0.74, 0.77] },
	{ name: 'grey', weight: 14, rgb: [0.42, 0.43, 0.46] },
	{ name: 'black', weight: 16, rgb: [0.12, 0.12, 0.13] },
	{ name: 'red', weight: 8, rgb: [0.72, 0.12, 0.13] },
	{ name: 'blue', weight: 9, rgb: [0.15, 0.28, 0.62] },
	{ name: 'green', weight: 5, rgb: [0.14, 0.42, 0.22] },
	{ name: 'yellow', weight: 3, rgb: [0.9, 0.74, 0.15] },
	{ name: 'brown', weight: 5, rgb: [0.42, 0.27, 0.16] }
];

const TOTAL = PAINTS.reduce((n, p) => n + p.weight, 0);

/** The kits' own pastel lift (tools/assets/kits.ts SOFT), so a tint sits beside their paint. */
const SATURATION = 0.92;
const LIFT = 0.1;

function pastel(rgb: readonly number[]): [number, number, number] {
	const l = 0.299 * rgb[0]! + 0.587 * rgb[1]! + 0.114 * rgb[2]!;
	const c = rgb.map((v) => {
		const s = l + (v - l) * SATURATION;
		return Math.min(1, Math.max(0, s + (1 - s) * LIFT));
	});
	return [c[0]!, c[1]!, c[2]!];
}

/** A well-mixed 0-1 from integers (a murmur-style finaliser). */
function unit(a: number, b: number, c: number): number {
	let h =
		Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35);
	h ^= h >>> 16;
	h = Math.imul(h, 0x7feb352d);
	h ^= h >>> 15;
	h = Math.imul(h, 0x846ca68b);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}

/** What `carTint` needs of a car: where it stands. */
export interface CarSpot {
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

/** The paint a car at `spot` wears, which `PAINTS` index, deterministically. */
export function paintIndex(spot: CarSpot): number {
	const gx = Math.round(spot.x * 4),
		gz = Math.round(spot.z * 4),
		gy = Math.round(spot.y * 4);
	let r = unit(gx, gz, gy) * TOTAL;
	for (let i = 0; i < PAINTS.length; i++) {
		r -= PAINTS[i]!.weight;
		if (r < 0) return i;
	}
	return 0;
}

/** The body tint of the car at `spot`: display RGB, pastel-lifted, a little different car to car. */
export function carTint(spot: CarSpot): [number, number, number] {
	const paint = PAINTS[paintIndex(spot)]!;
	const jitter = 0.94 + 0.12 * unit(Math.round(spot.z * 4), Math.round(spot.x * 4), 7);
	return pastel(paint.rgb.map((v) => Math.min(1, v * jitter)));
}
