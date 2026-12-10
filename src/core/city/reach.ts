// What a body on legs can reach in Macross City, and where the dead ends are
// (#439, rules 6 and 7). Read by city/placement's rules, so every placed thing
// answers to the same map:
//
// - **Rule 7, on legs**: the pilot on foot, or the machine in Guardian or
//   Battloid (which burn no fuel), walks the streets, climbs a terrace's road
//   ramps and stairs (#297), and crosses its road bridges, but never jumps an
//   8 m retaining wall. `onLegs` is the ground they reach from the street.
// - **Rule 6, dead ends**: a place with one way in. Two kinds in this city:
//   a raised block whose only way up is a single ramp or flight (a cul-de-sac
//   up top), and a lot with no frontage on its block's sidewalk (in at the
//   back of a gap between buildings: the alley). The street grid itself has
//   none; every street runs junction to junction.
//
// Engine-free; worked out once a layout.
import { SIDEWALK, type CityLayout, type Rect } from './layout';
import { levelsOf, type Side, type Terrace } from './levels';

/** How far past an edge to look for the surface it meets (m). */
const PAST = 1;
/** Heights within this are the same surface (m). */
const LEVEL = 0.05;

interface Surfaces {
	/** Each terrace's ways on or off it: ramps, flights and bridges. */
	readonly ways: ReadonlyMap<Terrace, number>;
	/** The terraces reached from the street on legs. */
	readonly reached: ReadonlySet<Terrace>;
}

const known = new WeakMap<CityLayout, Surfaces>();

const contains = (r: Rect, x: number, z: number) =>
	x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

/** The middle of a rect's `side` edge, `by` metres out past it. */
function past(r: Rect, side: Side, by = PAST): [number, number] {
	const mx = (r.x0 + r.x1) / 2,
		mz = (r.z0 + r.z1) / 2;
	if (side === 'x0') return [r.x0 - by, mz];
	if (side === 'x1') return [r.x1 + by, mz];
	if (side === 'z0') return [mx, r.z0 - by];
	return [mx, r.z1 + by];
}

function surfaces(layout: CityLayout): Surfaces {
	const got = known.get(layout);
	if (got) return got;
	const lv = levelsOf(layout);
	/** The terrace at (x, z) standing `y` high, or null: the street, or nothing at that height. */
	const at = (x: number, z: number, y: number) =>
		lv.terraces.find((t) => contains(t, x, z) && Math.abs(t.y - y) < LEVEL) ?? null;
	// Each way joins two surfaces: null is the street.
	const links: [Terrace | null, Terrace | null][] = [];
	for (const r of lv.ramps) {
		// It climbs along the wall it stands against: up top is the terrace past that wall.
		const top = at(...past(r, r.wall), r.y1);
		const foot = r.y0 < LEVEL ? null : at(...past(r, r.wall), r.y0);
		if (top) links.push([top, foot]);
	}
	for (const o of lv.overpasses) {
		const [a, b]: [Side, Side] = o.axis === 'x' ? ['x0', 'x1'] : ['z0', 'z1'];
		const ends = [at(...past(o, a), o.y), at(...past(o, b), o.y)];
		if (ends[0] && ends[1]) links.push([ends[0], ends[1]]);
	}
	// Terraces side by side at one height are one surface.
	for (let i = 0; i < lv.terraces.length; i++)
		for (let j = i + 1; j < lv.terraces.length; j++) {
			const a = lv.terraces[i]!,
				b = lv.terraces[j]!;
			const touch = a.x0 <= b.x1 && b.x0 <= a.x1 && a.z0 <= b.z1 && b.z0 <= a.z1;
			if (touch && Math.abs(a.y - b.y) < LEVEL) links.push([a, b]);
		}
	const ways = new Map<Terrace, number>(lv.terraces.map((t) => [t, 0]));
	for (const [a, b] of links) {
		if (a) ways.set(a, ways.get(a)! + 1);
		if (b) ways.set(b, ways.get(b)! + 1);
	}
	const reached = new Set<Terrace>();
	let grew = true;
	while (grew) {
		grew = false;
		for (const [a, b] of links) {
			const ra = a === null || reached.has(a),
				rb = b === null || reached.has(b);
			const next = ra && !rb ? b : rb && !ra ? a : null;
			if (next) {
				reached.add(next);
				grew = true;
			}
		}
	}
	const out = { ways, reached };
	known.set(layout, out);
	return out;
}

/** The top terrace standing at (x, z), or null for the street. */
function terraceAt(layout: CityLayout, x: number, z: number): Terrace | null {
	let top: Terrace | null = null;
	for (const t of levelsOf(layout).terraces)
		if (contains(t, x, z) && (!top || t.y > top.y)) top = t;
	return top;
}

/**
 * Rule 7: the ground at (x, z) is reached from the street on legs, on foot or
 * in Guardian or Battloid, with no afterburner: the street, or a terrace its
 * ramps, stairs and bridges lead up to.
 */
export function onLegs(layout: CityLayout, x: number, z: number): boolean {
	const t = terraceAt(layout, x, z);
	return !t || surfaces(layout).reached.has(t);
}

/** Rule 6: the ground at (x, z) is a raised block with one way up, or none. */
export function upADeadEnd(layout: CityLayout, x: number, z: number): boolean {
	const t = terraceAt(layout, x, z);
	return !!t && (surfaces(layout).ways.get(t) ?? 0) <= 1;
}

/** The block's ground a lot stands in (inside its sidewalks), or null. */
function blockOf(layout: CityLayout, lot: Rect): Rect | null {
	const xs = layout.streets.filter((s) => s.axis === 'z').map((s) => [s.at, s.width] as const);
	const zs = layout.streets.filter((s) => s.axis === 'x').map((s) => [s.at, s.width] as const);
	const cx = (lot.x0 + lot.x1) / 2,
		cz = (lot.z0 + lot.z1) / 2;
	const below = <T extends readonly [number, number]>(list: T[], v: number) =>
		list.filter(([at]) => at < v).sort((a, b) => b[0] - a[0])[0];
	const above = <T extends readonly [number, number]>(list: T[], v: number) =>
		list.filter(([at]) => at > v).sort((a, b) => a[0] - b[0])[0];
	const w = below(xs, cx),
		e = above(xs, cx),
		s = below(zs, cz),
		n = above(zs, cz);
	if (!w || !e || !s || !n) return null;
	return {
		x0: w[0] + w[1] / 2 + SIDEWALK,
		x1: e[0] - e[1] / 2 - SIDEWALK,
		z0: s[0] + s[1] / 2 + SIDEWALK,
		z1: n[0] - n[1] / 2 - SIDEWALK
	};
}

/**
 * Rule 6: a lot with no frontage on its block's sidewalk, so its doors open
 * only onto the gaps between buildings: in at the back of an alley.
 */
export function offTheStreet(layout: CityLayout, lot: Rect): boolean {
	const block = blockOf(layout, lot);
	if (!block) return false;
	const on = 0.05;
	return (
		lot.x0 > block.x0 + on &&
		lot.x1 < block.x1 - on &&
		lot.z0 > block.z0 + on &&
		lot.z1 < block.z1 - on
	);
}

/** Rule 6 for a building: in an alley, or up on a raised block with one way up. */
export function deadEndLot(layout: CityLayout, lot: Rect): boolean {
	const cx = (lot.x0 + lot.x1) / 2,
		cz = (lot.z0 + lot.z1) / 2;
	return offTheStreet(layout, lot) || upADeadEnd(layout, cx, cz);
}

/** Rule 7 for a building: its ground is reached on legs. */
export const lotOnLegs = (layout: CityLayout, lot: Rect): boolean =>
	onLegs(layout, (lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2);
