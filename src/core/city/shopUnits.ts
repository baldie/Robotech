// A street floor's shop units read off its walls (#1218, core/city/shopFit):
// apart so core/city/office can clear the White Dragon's units (#1318) without
// importing shopFit, which imports it. Engine-free.
import type { Interior, XZ } from './interior';

/** One shop unit, on plan: the door's middle, inward and along the front, and its extent. */
export interface ShopUnit {
	/** The street door's middle, on the facade. */
	readonly door: XZ;
	/** Into the shop from the door, and along the shopfront: unit vectors. */
	readonly n: XZ;
	readonly u: XZ;
	/** Its side walls' lines, along `u` from the door (negative and positive), and its back wall's, along `n`. */
	readonly left: number;
	readonly right: number;
	readonly depth: number;
	/** The back door's middle, along `u` from the door. */
	readonly backDoor: number;
	/** No walls of its own (#1487): the open floor behind a signed side no unit fronts (`shopZones`). */
	readonly open?: true;
}

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

/** How deep the floor behind a signed front with no unit is fitted as the shop (m, #1487): the deepest unit's. */
export const FRONT_DEPTH = 8;

/**
 * Where a street floor is its shop's (#1487): its units, and behind every
 * shopfront sign (`Interior.fronts`) the open floor a unit's depth deep along
 * the rest of that facade, the units' spans left out, in bays a unit or two
 * wide, each entered by the side's lobby door where it holds one, else
 * straight in from the street (`open`: no walls of its own). Units are laid along one street only, in the
 * bays the core leaves clear (interior.ts `groundFloor`), but a shop is
 * signed on every street it faces and across its whole front: the sign wins,
 * so what stands behind it is its kind's. Empty on any floor but a signed
 * street floor. The White Dragon's room (#1318) takes the same open zones, so no office
 * stands behind its signs beyond its units (#1784).
 */
export function shopZones(inside: Interior, k: number): ShopUnit[] {
	const floor = inside.floors[k];
	if (!floor || floor.level !== 0 || inside.shop === undefined) return [];
	const units = shopUnits(inside, k);
	const out = [...units];
	const done: XZ[] = [];
	for (const f of inside.fronts ?? []) {
		const n: XZ = [-f.out[0], -f.out[1]];
		const u: XZ = [-n[1], n[0]];
		// One stretch a side: a later sign on it adds nothing.
		const onSide = (p: XZ) => Math.abs(dot(sub(p, f.at), f.out)) < 0.6;
		if (done.some(onSide)) continue;
		// The facade's edge the sign hangs on.
		const edge = edgeAt(floor.outline, f.at, f.out);
		if (!edge) continue;
		// The facade's length, and the sign's own where it overhangs a chamfered corner.
		const along = (p: XZ) => dot(sub(p, f.at), u);
		const ends = [along(edge[0]), along(edge[1])];
		const s0 = Math.min(Math.min(...ends) + EDGE_INSET, -f.width / 2),
			s1 = Math.max(Math.max(...ends) - EDGE_INSET, f.width / 2);
		done.push(f.at);
		// The side's lobby doors: a bay holding one is entered by it.
		const doors = inside.doors
			.filter((d) => d.street && !d.shop && !d.back && d.party === undefined && !d.onto)
			.map((d): XZ => [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2])
			.filter((m) => onSide(m));
		// What the walled units on this side take of it: the open stretch is the rest.
		const taken = units
			.filter((x) => onSide(x.door) && dot(x.n, n) > 0.99)
			.map((x) => [along(x.door) + x.left, along(x.door) + x.right] as const)
			.sort((p, q) => p[0] - q[0]);
		const spans: [number, number][] = [];
		let from = s0;
		for (const [a, b] of taken) {
			if (a > from) spans.push([from, Math.min(a, s1)]);
			from = Math.max(from, b);
		}
		if (from < s1) spans.push([from, s1]);
		for (const [s0b, s1b] of spans) {
			if (s1b - s0b < MIN_SPAN) continue;
			// Bays a unit's width or two: each its kind's fit, so it is the shop's all along.
			const bays = Math.max(1, Math.round((s1b - s0b) / FRONT_BAY));
			const w = (s1b - s0b) / bays;
			for (let i = 0; i < bays; i++) {
				const a = s0b + i * w,
					b = a + w;
				const inBay = doors.find((m) => along(m) > a + 1 && along(m) < b - 1);
				const c = inBay ? along(inBay) : (a + b) / 2;
				const door: XZ = [f.at[0] + u[0] * c, f.at[1] + u[1] * c];
				out.push({
					door,
					n,
					u,
					left: a - c,
					right: b - c,
					depth: FRONT_DEPTH,
					backDoor: 0,
					open: true
				});
			}
		}
	}
	return out;
}

/** The narrowest open stretch kept (m): a strip beside a unit holds no fixture, but no office either. */
const MIN_SPAN = 0.3;

/** An open stretch's bays along its facade (m): two shop bays, a middling unit's width. */
const FRONT_BAY = 12;

/** Off a facade's corners (m): a zone keeps clear of the next wall's skin. */
const EDGE_INSET = 0.6;

/** The outline's edge through `at` facing `out`: a straight facade's two ends. */
function edgeAt(outline: readonly XZ[], at: XZ, out: XZ): [XZ, XZ] | null {
	for (let i = 0; i < outline.length; i++) {
		const a = outline[i]!,
			b = outline[(i + 1) % outline.length]!;
		const e = sub(b, a);
		const l = Math.hypot(e[0], e[1]);
		if (l < 1) continue;
		const t: XZ = [e[0] / l, e[1] / l];
		// Its outward normal is either side of the edge: the sign's own.
		if (Math.abs(t[0] * out[0] + t[1] * out[1]) > 0.01) continue;
		const q = sub(at, a);
		const s = dot(q, t);
		if (Math.abs(q[0] * t[1] - q[1] * t[0]) < 0.6 && s > -0.5 && s < l + 0.5) return [a, b];
	}
	return null;
}

/** A floor's shop units, from its walls and its shop doors (street floor `shops` plans only). */
export function shopUnits(inside: Interior, k: number): ShopUnit[] {
	const floor = inside.floors[k];
	if (!floor || floor.plan !== 'shops' || floor.level !== 0) return [];
	const units = floor.walls.filter((w) => w.kind === 'unit');
	const out: ShopUnit[] = [];
	for (const d of inside.doors) {
		if (!d.shop || !d.street || d.back || d.party !== undefined) continue;
		const door: XZ = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
		const ol = Math.hypot(d.out[0], d.out[1]) || 1;
		const n: XZ = [-d.out[0] / ol, -d.out[1] / ol];
		const u: XZ = [-n[1], n[0]];
		// The back wall: across the door's line, parallel to the front, with a doorway.
		let depth = Infinity;
		let backDoor = 0;
		for (const w of units) {
			if (!w.gaps.length) continue;
			const a = sub(w.a, door),
				b = sub(w.b, door);
			if (Math.abs(dot(a, n) - dot(b, n)) > 0.05) continue;
			const v = dot(a, n);
			const ua = dot(a, u),
				ub = dot(b, u);
			if (v <= 1 || Math.min(ua, ub) > 0 || Math.max(ua, ub) < 0 || v >= depth) continue;
			depth = v;
			const g = w.gaps[0]!;
			const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
			const m = (g.from + g.to) / 2 / l;
			backDoor = ua + (ub - ua) * m;
		}
		if (!Number.isFinite(depth)) continue;
		// The side walls: along the inward line, either side of the door.
		let left = -Infinity,
			right = Infinity;
		for (const w of units) {
			if (w.gaps.length) continue;
			const a = sub(w.a, door),
				b = sub(w.b, door);
			if (Math.abs(dot(a, u) - dot(b, u)) > 0.05) continue;
			const s = dot(a, u);
			if (Math.max(dot(a, n), dot(b, n)) < depth * 0.5) continue;
			if (s < 0 && s > left) left = s;
			if (s > 0 && s < right) right = s;
		}
		if (!Number.isFinite(left) || !Number.isFinite(right)) continue;
		out.push({ door, n, u, left, right, depth, backDoor });
	}
	return out;
}

/** Is (x, z) inside one of the units: between its side walls, from its shopfront to its back wall? */
export function inShopUnits(units: readonly ShopUnit[], x: number, z: number): boolean {
	return units.some((u) => {
		const q: XZ = [x - u.door[0], z - u.door[1]];
		const s = dot(q, u.u),
			v = dot(q, u.n);
		return s > u.left && s < u.right && v > -0.5 && v < u.depth + 0.2;
	});
}
