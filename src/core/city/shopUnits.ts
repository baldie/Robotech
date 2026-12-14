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
}

const sub = (p: XZ, q: XZ): XZ => [p[0] - q[0], p[1] - q[1]];
const dot = (p: XZ, q: XZ) => p[0] * q[0] + p[1] * q[1];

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
