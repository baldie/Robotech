/**
 * Where the city's planters stand (#3549, #3778). Each is laid out by its
 * middle, but its box is 3 to 4.8 m from there to a side, square to the grid:
 * some reached out over the avenue's or the hull road's kerb, stood in a
 * street lamp, tree, bench or another planter, or left a shop door too little
 * room to walk out of.
 *
 * So once the street's props are all laid, each planter that does is stood on
 * the nearest spot where it does none of that, and nothing else moves: no draw
 * is made here, and none is spared. One with no such spot near is left out.
 */
import { inBand } from './hull';
import type { CityLayout, Prop, PropKind, Rect } from './layout';
import { PLANTER } from './solids';
import { hitsWay, locate } from './ways';

/** Between a planter's box and the road's kerb (m). */
const KERB_GAP = 0.3;
/** Between a planter's box and a building: a pilot walks out of any door in it, and along it. */
const WALL_GAP = 1.1;
/** Between a planter's box and another's: a pilot walks between, or they stand apart enough to read as two. */
const PLANTER_GAP = 1;
/**
 * Between a planter's box and the middle of a street prop it must not sit in or
 * clip (#3549, #3778): each no wider than `ROOM` so a settled planter stays put.
 */
const KEEP_GAP: Partial<Record<PropKind, number>> = {
	lamp: 0.6,
	tree: 0.6,
	bench: 1.5
};
/** The sizes a planter with no room at its own is tried at: the smallest laid, then a tub. */
const SMALLER = [1, 0.7];
/** How far a planter may be stood from where it was laid, and the steps it is tried in (m). */
const REACH = 15;
const STEP = 0.5;
/** As far from a planter's first spot as anything can matter to where it ends (m). */
const NEAR = REACH + 12;

/** How much room a moved planter leaves round the middle of what stands there already (m); 1 for the rest. */
const ROOM: Partial<Record<PropKind, number>> = { car: 2.5, sedan: 2.8, van: 2.8, bench: 1.5 };

type Ground = Pick<
	CityLayout,
	'streets' | 'buildings' | 'open' | 'highway' | 'gantries' | 'ways' | 'superblocks' | 'hull'
>;

const boxOf = (x: number, z: number, size: number, pad = 0): Rect => {
	const h = PLANTER.half * size + pad;
	return { x0: x - h, x1: x + h, z0: z - h, z1: z + h };
};
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
const holds = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/** Does `r` reach a road: a grid street not built over by a superblock, a way's, or the hull and its bent road? */
function onRoad(city: Ground, r: Rect): boolean {
	const cx = (r.x0 + r.x1) / 2,
		cz = (r.z0 + r.z1) / 2;
	const corner = Math.hypot(r.x1 - cx, r.z1 - cz);
	for (const w of city.ways ?? []) {
		// Most stand nowhere near one: its middle too far off for a corner to reach.
		const at = locate(w, cx, cz);
		if (at && Math.abs(at.across) <= w.width / 2 + corner && hitsWay(w, r, w.width / 2))
			return true;
	}
	const { hull } = city;
	if (hull) {
		const n = Math.ceil(r.x1 - r.x0);
		for (let i = 0; i <= n; i++) {
			const x = r.x0 + ((r.x1 - r.x0) * i) / n;
			if (inBand(hull, x, r.z0) || inBand(hull, x, r.z1)) return true;
		}
	}
	const closed = (city.superblocks ?? []).some(
		(m) => r.x0 >= m.x0 && r.x1 <= m.x1 && r.z0 >= m.z0 && r.z1 <= m.z1
	);
	return (
		!closed &&
		city.streets.some((s) =>
			overlaps(
				r,
				s.axis === 'x'
					? { x0: s.from, x1: s.to, z0: s.at - s.width / 2, z1: s.at + s.width / 2 }
					: { z0: s.from, z1: s.to, x0: s.at - s.width / 2, x1: s.at + s.width / 2 }
			)
		)
	);
}

/** The offsets a planter is tried at, nearest first. */
const OFFSETS: readonly (readonly [number, number])[] = (() => {
	const out: [number, number][] = [];
	const n = Math.floor(REACH / STEP);
	for (let i = -n; i <= n; i++)
		for (let k = -n; k <= n; k++)
			if ((i || k) && Math.hypot(i, k) <= n) out.push([i * STEP, k * STEP]);
	return out.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
})();

/** `props` with every ground planter stood clear of the roads, the buildings, the lamps, the trees, the benches and the other planters. */
export function settlePlanters(props: readonly Prop[], city: Ground): Prop[] {
	const planters = props.filter((p) => p.kind === 'planter' && p.y === 0);
	const others = props.filter((p) => p.kind !== 'planter' && p.y === 0);
	/** Those before the one in hand, where they stand now; those after it, where they were laid. */
	const stood: Prop[] = [];
	const spots = new Map<Prop, Prop | null>();
	const walls = city.buildings.flatMap((b) => [b.lot, ...b.parts.filter((q) => q.y0 < 3)]);
	const posts = [
		...(city.highway?.pylons ?? []),
		...city.gantries.flatMap((g) => g.posts.map((z) => ({ x: (g.x0 + g.x1) / 2, z })))
	];
	planters.forEach((p, i) => {
		const near = <T extends { x: number; z: number }>(list: readonly T[]) =>
			list.filter((q) => Math.abs(q.x - p.x) < NEAR && Math.abs(q.z - p.z) < NEAR);
		const reach = boxOf(p.x, p.z, p.size, REACH + WALL_GAP);
		const lots = walls.filter((r) => overlaps(r, reach));
		const about = near(others);
		const kept = about.filter((q) => KEEP_GAP[q.kind] !== undefined);
		const before = near(stood);
		const clear = (x: number, z: number, size: number) =>
			!lots.some((r) => overlaps(r, boxOf(x, z, size, WALL_GAP))) &&
			!kept.some((q) => holds(boxOf(x, z, size, KEEP_GAP[q.kind]!), q.x, q.z)) &&
			!onRoad(city, boxOf(x, z, size, KERB_GAP));
		const apart = (list: readonly Prop[], x: number, z: number, size: number, gap: number) =>
			!list.some((q) => overlaps(boxOf(q.x, q.z, q.size), boxOf(x, z, size, gap)));
		if (clear(p.x, p.z, p.size) && apart(before, p.x, p.z, p.size, 0)) {
			stood.push(p);
			return;
		}
		const all = [...before, ...near(planters.slice(i + 1))];
		const opens = city.open.filter((o) => overlaps(o, reach) && !holds(o, p.x, p.z));
		const poles = near(posts);
		const free = (x: number, z: number, size: number) =>
			apart(all, x, z, size, PLANTER_GAP) &&
			!about.some((q) => holds(boxOf(x, z, size, ROOM[q.kind] ?? 1), q.x, q.z)) &&
			!poles.some((q) => holds(boxOf(x, z, size, 3), q.x, q.z)) &&
			!opens.some((o) => overlaps(o, boxOf(x, z, size))) &&
			clear(x, z, size);
		// As big as it was laid, else smaller.
		let to: Prop | null = null;
		for (const size of [p.size, ...SMALLER.filter((v) => v < p.size)]) {
			const by = OFFSETS.find(([dx, dz]) => free(p.x + dx, p.z + dz, size));
			if (by) {
				to = { ...p, x: p.x + by[0], z: p.z + by[1], size };
				break;
			}
		}
		spots.set(p, to);
		if (to) stood.push(to);
	});
	return props.flatMap((p) => {
		const to = spots.get(p);
		return to === undefined ? [p] : to ? [to] : [];
	});
}
