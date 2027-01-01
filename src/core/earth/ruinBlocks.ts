/**
 * Standing ruins further out in the Earth town (#3405): lays weathered shells,
 * corner shops, warehouses, gas stations and a water tower (./ruinPlans) from
 * the edge of the middle blocks (`middleOf`) outwards into the rubble ring.
 *
 * Placed right after the town's houses so props, rubble mounds, garages, trucks,
 * Flowers of Life, yards and street barricades all keep clear of them. Every
 * seed places all five kinds, spread round all sides of the middle blocks,
 * clear of every street, sidewalk, approach corridor, house and the mesa.
 *
 * Engine-free, on a random stream of its own so none of the houses' draws move.
 */
import { seeded } from '../breach/random';
import { SIDEWALK, type Building, type Rect, type Street } from '../city/layout';
import { PREFAB, prefabBuilding } from '../city/prefabs';
import type { Side } from '../depot/depots';
import { middleOf } from './homeBlocks';
import { HIVE, hiveRects, type Hive } from './hive';
import { outwards } from './land';
import { atMesa } from './mesa';
import { ruinFootSize, type RuinId } from './ruinPlans';

/** Standing ruins laid per town: every kind present, big footprints placed first. */
export const RUIN_ROSTER: readonly {
	readonly id: RuinId;
	readonly ring: 'edge' | 'outer';
}[] = [
	{ id: 'ruin-warehouse', ring: 'outer' },
	{ id: 'ruin-warehouse', ring: 'outer' },
	{ id: 'ruin-gas', ring: 'edge' },
	{ id: 'ruin-gas', ring: 'outer' },
	{ id: 'ruin-shell', ring: 'edge' },
	{ id: 'ruin-shell', ring: 'outer' },
	{ id: 'ruin-shell', ring: 'outer' },
	{ id: 'ruin-shop', ring: 'edge' },
	{ id: 'ruin-shop', ring: 'edge' },
	{ id: 'ruin-shop', ring: 'outer' },
	{ id: 'water-tower', ring: 'outer' }
];

export const RUIN_BOUNDS = {
	/** Keeps edge pose (x = 305) beyond every lot and outside pose (x = -450) > 100 m west of every lot (#3815). */
	x0: -345,
	x1: 296,
	z0: -310,
	z1: 310,
	/** Minimum gap (m) between any standing ruin and any house or other ruin. */
	gap: 8,
	/** Outer ring distance bounds (m, `outwards`). */
	outerMin: 195,
	outerMax: 310
} as const;

type Rnd = () => number;
const cm = (v: number) => Math.round(v * 100) / 100;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

const close = (a: Rect, b: Rect, by: number) =>
	a.x0 < b.x1 + by && a.x1 > b.x0 - by && a.z0 < b.z1 + by && a.z1 > b.z0 - by;

function lotSize(id: RuinId, side: Side): { readonly dx: number; readonly dz: number } {
	const { wide, deep } = ruinFootSize(id);
	const room = 2 * PREFAB.margin;
	const a = wide + room;
	const d = deep + room;
	return side === 'z0' || side === 'z1' ? { dx: a, dz: d } : { dx: d, dz: a };
}

/** A street-facing lot along the outer main street, north/south of the back lanes, or an outer side street. */
function edgeCandidate(
	rnd: Rnd,
	id: RuinId,
	main: Street,
	sides: readonly Street[],
	middle: Rect
): { readonly lot: Rect; readonly side: Side } {
	const band = Math.floor(rnd() * 3);
	const setback = range(rnd, 1.5, 4.5);
	if (band === 0) {
		// Outer main street, west or east of the middle blocks.
		const east = rnd() < 0.5;
		const side: Side = rnd() < 0.5 ? 'z0' : 'z1';
		const { dx, dz } = lotSize(id, side);
		const xMin = east ? middle.x1 + 10 : main.from + 4;
		const xMax = east ? main.to - 4 - dx : middle.x0 - 10 - dx;
		const x0 = cm(xMin < xMax ? range(rnd, xMin, xMax) : xMin);
		const roadEdge = main.width / 2 + SIDEWALK + setback;
		const z0 = cm(side === 'z0' ? roadEdge : -roadEdge - dz);
		return { lot: { x0, x1: cm(x0 + dx), z0, z1: cm(z0 + dz) }, side };
	}
	if (band === 1) {
		// Just north or south of the back lanes, facing the lane.
		const north = rnd() < 0.5;
		const side: Side = north ? 'z0' : 'z1';
		const { dx, dz } = lotSize(id, side);
		const x0 = cm(range(rnd, middle.x0 - 45, middle.x1 + 45 - dx));
		const z0 = cm(north ? middle.z1 + setback : middle.z0 - setback - dz);
		return { lot: { x0, x1: cm(x0 + dx), z0, z1: cm(z0 + dz) }, side };
	}
	// Outer side street beyond the middle blocks.
	const street = pick(rnd, [sides[0]!, sides.at(-1)!]);
	const north = rnd() < 0.5;
	const side: Side = rnd() < 0.5 ? 'x0' : 'x1';
	const { dx, dz } = lotSize(id, side);
	const roadEdge = street.width / 2 + SIDEWALK + setback;
	const x0 = cm(side === 'x0' ? street.at + roadEdge : street.at - roadEdge - dx);
	const zMin = north ? middle.z1 + 2 : street.from - 30;
	const zMax = north ? street.to + 30 - dz : middle.z0 - 2 - dz;
	const z0 = cm(zMin < zMax ? range(rnd, zMin, zMax) : zMin);
	return { lot: { x0, x1: cm(x0 + dx), z0, z1: cm(z0 + dz) }, side };
}

/** An outskirts lot in one of four quadrants (`q`: 0..3) so standing ruins surround the town. */
function outerCandidate(
	rnd: Rnd,
	id: RuinId,
	q: number
): { readonly lot: Rect; readonly side: Side } {
	const sx = q & 1 ? 1 : -1;
	const sz = q & 2 ? 1 : -1;
	const side: Side = rnd() < 0.5 ? (sz > 0 ? 'z0' : 'z1') : sx > 0 ? 'x0' : 'x1';
	const { dx, dz } = lotSize(id, side);
	const xMin = sx > 0 ? 15 : RUIN_BOUNDS.x0;
	const xMax = sx > 0 ? RUIN_BOUNDS.x1 - dx : -15 - dx;
	const zMin = sz > 0 ? 18 : RUIN_BOUNDS.z0;
	const zMax = sz > 0 ? RUIN_BOUNDS.z1 - dz : -18 - dz;
	const x0 = cm(range(rnd, xMin, xMax));
	const z0 = cm(range(rnd, zMin, zMax));
	return { lot: { x0, x1: cm(x0 + dx), z0, z1: cm(z0 + dz) }, side };
}

/** An outskirts lot by the hive's crater (#4365): something to come up behind. */
function craterCandidate(
	rnd: Rnd,
	id: RuinId,
	crater: { readonly x: number; readonly z: number }
): { readonly lot: Rect; readonly side: Side } {
	const a = rnd() * 2 * Math.PI;
	const r = HIVE.reach + range(rnd, 14, 60);
	const side = pick(rnd, ['x0', 'x1', 'z0', 'z1'] as const);
	const { dx, dz } = lotSize(id, side);
	const x0 = cm(crater.x + Math.sin(a) * r - dx / 2);
	const z0 = cm(crater.z + Math.cos(a) * r - dz / 2);
	return { lot: { x0, x1: cm(x0 + dx), z0, z1: cm(z0 + dz) }, side };
}

/** Whether `lot` stands clear of the middle blocks, streets, approach corridor, mesa and other buildings. */
function fits(
	lot: Rect,
	middle: Rect,
	roads: readonly Rect[],
	taken: readonly Rect[],
	ring: 'edge' | 'outer'
): boolean {
	if (
		lot.x0 < RUIN_BOUNDS.x0 ||
		lot.x1 > RUIN_BOUNDS.x1 ||
		lot.z0 < RUIN_BOUNDS.z0 ||
		lot.z1 > RUIN_BOUNDS.z1
	)
		return false;
	if (close(lot, middle, 0.5)) return false;
	if (roads.some((r) => close(lot, r, 0.2))) return false;
	// Keep the main street's west and east ends (spawn, chase entry, edge pose) wide open.
	if ((lot.x0 < -275 || lot.x1 > 275) && lot.z0 < 15 && lot.z1 > -15) return false;
	const mx = (lot.x0 + lot.x1) / 2;
	const mz = (lot.z0 + lot.z1) / 2;
	const d = outwards(mx, mz);
	if (ring === 'outer' && (d < RUIN_BOUNDS.outerMin || d > RUIN_BOUNDS.outerMax)) return false;
	if (ring === 'edge' && d > RUIN_BOUNDS.outerMax) return false;
	const rad = Math.hypot(lot.x1 - lot.x0, lot.z1 - lot.z0) / 2;
	if (atMesa(mx, mz, rad + 6)) return false;
	if (taken.some((b) => close(lot, b, RUIN_BOUNDS.gap))) return false;
	return true;
}

interface Ruin {
	readonly id: RuinId;
	readonly lot: Rect;
	readonly side: Side;
}

/** At least this many ruins stand this near the foot of the hive's crater (m): something to come up behind. */
const COVER = { many: 4, near: 62 } as const;

/**
 * `laid` with the hive (#4365) in the town: whichever stood in its ground is moved to beside
 * it, and if that leaves it bare, the furthest of those on its own side of town. All the
 * rest stay where they are without it, on a random stream of its own.
 */
function roundCrater(
	seed: number,
	laid: readonly Ruin[],
	hive: Hive,
	middle: Rect,
	roads: readonly Rect[],
	existing: readonly Building[]
): Ruin[] {
	const rnd = seeded((seed ^ 0x4365_d4) >>> 0);
	const keeps = hiveRects(hive);
	const off = ({ lot: l }: Ruin) =>
		Math.hypot((l.x0 + l.x1) / 2 - hive.x, (l.z0 + l.z1) / 2 - hive.z) - HIVE.reach;
	const inWay = (r: Ruin) => keeps.some((k) => close(r.lot, k, RUIN_BOUNDS.gap));
	const moved = new Set(laid.filter(inWay));
	const spare = laid
		.filter((r) => !moved.has(r) && off(r) >= COVER.near && (r.lot.z0 + r.lot.z1) * hive.z > 0)
		.sort((a, b) => off(b) - off(a));
	const near = laid.filter((r) => !moved.has(r) && off(r) < COVER.near).length;
	for (const r of spare.slice(0, Math.max(0, COVER.many - near - moved.size))) moved.add(r);
	const taken = [
		...existing.map((b) => b.lot),
		...keeps,
		...laid.filter((r) => !moved.has(r)).map((r) => r.lot)
	];
	return laid.flatMap((r): Ruin[] => {
		if (!moved.has(r)) return [r];
		for (let k = 0; k < 800; k++) {
			const at = craterCandidate(rnd, r.id, hive);
			if (!fits(at.lot, middle, roads, taken, 'outer')) continue;
			taken.push(at.lot);
			return [{ id: r.id, ...at }];
		}
		// Nowhere by it: gone if it was in the way, else as it was.
		if (inWay(r)) return [];
		taken.push(r.lot);
		return [r];
	});
}

/** The standing ruins for `seed`'s town, laid outside `middleOf(sides)` and clear of `existing`. */
export function layRuins(
	seed: number,
	main: Street,
	sides: readonly Street[],
	roads: readonly Rect[],
	existing: readonly Building[],
	/** The gas stations stand whole (#4019). */
	wholeGas = false,
	/** The Invid hive (#4365), which a few of them make way for. */
	hive?: Hive
): Building[] {
	const rnd = seeded((seed ^ 0x3405_a1) >>> 0);
	const middle = middleOf(sides);
	const taken: Rect[] = existing.map((b) => b.lot);
	const laid: Ruin[] = [];
	// Spread outskirts ruins across all four quadrants in a shuffled cycle.
	const quads = [0, 1, 2, 3];
	for (let i = quads.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[quads[i], quads[j]] = [quads[j]!, quads[i]!];
	}
	let qTurn = 0;
	for (const { id, ring } of RUIN_ROSTER) {
		const q = quads[qTurn++ % quads.length]!;
		let placed: { readonly lot: Rect; readonly side: Side } | null = null;
		// First try the requested ring (and quadrant for outer), then fall back across any quadrant.
		for (let k = 0; k < 500 && !placed; k++) {
			const cand =
				ring === 'edge' && k < 300
					? edgeCandidate(rnd, id, main, sides, middle)
					: outerCandidate(rnd, id, k < 250 ? q : Math.floor(rnd() * 4));
			const checkRing = ring === 'edge' && k < 300 ? 'edge' : 'outer';
			if (fits(cand.lot, middle, roads, taken, checkRing)) placed = cand;
		}
		if (!placed) continue;
		taken.push(placed.lot);
		laid.push({ id, ...placed });
	}
	const stand = hive ? roundCrater(seed, laid, hive, middle, roads, existing) : laid;
	return stand.map(({ id, lot, side }) =>
		prefabBuilding({ lot }, id, side, false, false, wholeGas && id === 'ruin-gas')
	);
}
