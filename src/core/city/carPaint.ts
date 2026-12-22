// Car colours (#358): a body tint per parked car, on top of the pack's own paint.
//
// River City's cars (#1044), the only cars since #1082, are found by their
// baked tint slot (`riverTags`): their body paint is the `body` slot, their
// lamps are lit.
//
// Engine-free. Two halves:
//  - which tint a car wears (`carTint`): seeded by where it stands, so it is the
//    same every visit to the same city, and needs no draw from the dressing's
//    random streams (placements do not shift).
//  - the tint itself: a 2009 street, pastel-lifted like the kits (#242).
import { isCar, type ItemRef, type KitId } from './kits';
import { slotWeights, TINTED_SLOTS } from './slots';

/**
 * River City's cars (#1044): their body paint is baked as a tint slot
 * (core/city/slots `body`, tools/assets/eh98.ts), their lamps lit (vertex
 * alpha 0), so neither is looked up by colour. Every item of the kit but its
 * rubble: shut, with a door open, and the far hull (its body slotted too).
 */
export const isCarItem = (item: ItemRef): boolean => item.startsWith('rivercars/') && isCar(item);

/** The taxi keeps its yellow (#1044, the spec): its body takes no tint. */
const KEEPS_ITS_PAINT = (item: ItemRef): boolean => item.startsWith('rivercars/taxi');

/** A car's lamp in the shader's `paint` (#807): lit amber with its hazards. */
export const LAMP_TAG = -1;
/** A car's wheel in the shader's `paint` (#1335): gone once the car is wrecked. */
export const WHEEL_TAG = -2;
/**
 * A car's paint that keeps its own colour (#2415): the taxi's yellow body and
 * every car's accent (the classic's white roof). Untinted, but it glints where
 * it faces up, as the tinted body does (render/city/propShader CAR_SHINE).
 */
export const BARE_TAG = 2;

/**
 * The wheels of a baked car (#1335): a corner per vertex, a triangle every
 * three (render/city/kitView's layout), 1 for each vertex of a wheel. A wheel
 * is a piece of the car (triangles joined by shared corners) that stands on
 * the ground and stays under WHEEL_TOP: the baked cars' tyre-and-rim pieces
 * (four), or the far hull's two axle boxes. Nothing else of a car touches
 * the ground. Positions in the car's own frame, its ground at y 0.
 */
export function wheelVertices(positions: ArrayLike<number>, count: number): Uint8Array {
	const out = new Uint8Array(count);
	const tris = Math.floor(count / 3);
	const parent = Int32Array.from({ length: tris }, (_, i) => i);
	const find = (i: number): number => {
		while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
		return i;
	};
	const corner = new Map<string, number>();
	for (let v = 0; v < tris * 3; v++) {
		const key = `${Math.round(positions[v * 3]! * 1e3)},${Math.round(positions[v * 3 + 1]! * 1e3)},${Math.round(positions[v * 3 + 2]! * 1e3)}`;
		const t = (v / 3) | 0;
		const seen = corner.get(key);
		if (seen === undefined) corner.set(key, t);
		else {
			const a = find(seen),
				b = find(t);
			if (a !== b) parent[a] = b;
		}
	}
	const low = new Map<number, number>(),
		high = new Map<number, number>();
	for (let v = 0; v < tris * 3; v++) {
		const r = find((v / 3) | 0);
		const y = positions[v * 3 + 1]!;
		low.set(r, Math.min(low.get(r) ?? Infinity, y));
		high.set(r, Math.max(high.get(r) ?? -Infinity, y));
	}
	for (let v = 0; v < tris * 3; v++) {
		const r = find((v / 3) | 0);
		if (low.get(r)! < WHEEL_GROUND && high.get(r)! < WHEEL_TOP) out[v] = 1;
	}
	return out;
}

/**
 * How far under a car's highest paint its roof panel reaches, m (#2478): the
 * baked cars' roofs stand 1.47 m (sedan, classic, taxi), 1.5 (hatch) and 2.04 (van),
 * their bonnets and boots 0.2 m or more lower. The ev's roof is glass (1.52 m):
 * its paint tops out at 1.22 m, so it does not glint near by.
 */
export const ROOF_DEPTH = 0.12;

/**
 * The height of a car's roof (#2478): the highest vertex of its paint (body
 * or accent tags, not a lamp or wheel) over all its parts. `-Infinity` if none.
 * `parts` pair a part's positions with its `paintTags`.
 */
export function roofTop(
	parts: readonly { positions: ArrayLike<number>; tags: ArrayLike<number> }[]
): number {
	let top = -Infinity;
	for (const { positions, tags } of parts)
		for (let i = 0; i < tags.length; i++)
			if (tags[i]! > 0) top = Math.max(top, positions[i * 3 + 1]!);
	return top;
}

/**
 * 1 on each paint vertex of one part within ROOF_DEPTH of the car's `top`
 * (#2478): the roof above the cabin, the only paint that glints. Bonnet, boot,
 * doors and sills stand lower, so they never do.
 */
export function roofVertices(
	positions: ArrayLike<number>,
	tags: ArrayLike<number>,
	top: number
): Float32Array {
	const out = new Float32Array(tags.length);
	for (let i = 0; i < tags.length; i++)
		if (tags[i]! > 0 && positions[i * 3 + 1]! >= top - ROOF_DEPTH) out[i] = 1;
	return out;
}

/** A wheel touches the ground: its lowest point under this, m. */
const WHEEL_GROUND = 0.03;
/** ...and its top under this, m: the cars' wheels stand 0.6 to 0.7 m. */
const WHEEL_TOP = 0.9;

/**
 * A River City car's tags (#1044): 1 its body's slot (BARE_TAG on the taxi,
 * which keeps its yellow), BARE_TAG its accent slot (#2415), LAMP_TAG a lamp (lit: alpha under a half), WHEEL_TAG a wheel (#1335, with
 * `positions`), 0 the rest. `count` its vertices.
 */
function riverTags(
	item: ItemRef,
	colours: ArrayLike<number> | null | undefined,
	uv2: ArrayLike<number> | null | undefined,
	count: number,
	positions: ArrayLike<number> | null | undefined
): Float32Array {
	const body = slotWeights(uv2, count, ['body']);
	const accent = slotWeights(uv2, count, ['accent']);
	const keeps = KEEPS_ITS_PAINT(item);
	const out = new Float32Array(count);
	for (let i = 0; i < count; i++)
		out[i] = body[i] ? (keeps ? BARE_TAG : body[i]!) : accent[i] ? BARE_TAG : 0;
	if (colours)
		for (let i = 0; i < count; i++) if ((colours[i * 4 + 3] ?? 1) < 0.5) out[i] = LAMP_TAG;
	if (positions) {
		const wheels = wheelVertices(positions, count);
		for (let i = 0; i < count; i++) if (wheels[i]) out[i] = WHEEL_TAG;
	}
	return out;
}

/**
 * The prop shader's per-vertex `paint` (render/city/propShader SLOT_TINT) for
 * any item, or null when nothing of it takes a tint: a car's tags as
 * `riverTags` reads them off its slots, lamps and (with `positions`, a corner
 * per vertex) wheels; otherwise 1 on each vertex whose baked slot
 * (core/city/slots, `uv2`) is one its kit tints (TINTED_SLOTS). `count` is
 * the item's vertices.
 */
export function paintTags(
	item: ItemRef,
	colours: ArrayLike<number> | null | undefined,
	uv2: ArrayLike<number> | null | undefined,
	count: number,
	positions?: ArrayLike<number> | null
): Float32Array | null {
	if (isCarItem(item)) return riverTags(item, colours, uv2, count, positions);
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
