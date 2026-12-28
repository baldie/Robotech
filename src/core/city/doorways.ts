// The ground outside every street and back door (#1045): where a pilot steps
// out, nothing the dressing stands may be. The old props never knew the doors
// (they came after, #1065); the packs' props keep clear of them, each slid
// along the facade off the doorway it would block.
import { streetDoorsOf, type StreetDoor } from './interior';
import type { CityLayout } from './layout';
import { groundAt } from './levels';

/** Metres past each side of a doorway, and out from its wall, kept clear. */
export const DOORWAY_SIDE = 0.4;
export const DOORWAY_DEPTH = 2.4;

/** A door at the ground, in its own frame: from `a`, `l` metres along `u`, out along `out`. */
export interface GroundDoor {
	readonly a: readonly [number, number];
	readonly u: readonly [number, number];
	readonly out: readonly [number, number];
	readonly l: number;
}

const CELL = 16;
const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
const indexes = new WeakMap<CityLayout, Map<number, GroundDoor[]>>();

function ground(layout: CityLayout, d: StreetDoor): GroundDoor | null {
	if (!d.street) return null;
	const ux = d.b[0] - d.a[0],
		uz = d.b[1] - d.a[1];
	const l = Math.hypot(ux, uz);
	if (l < 0.1) return null;
	// Only a door a step off the ground outside it: not one up a storey (#996).
	const ox = d.a[0] + (ux / 2 + d.out[0] * 1.2),
		oz = d.a[1] + (uz / 2 + d.out[1] * 1.2);
	if (d.y0 > groundAt(layout, ox, oz) + 1) return null;
	return { a: d.a, u: [ux / l, uz / l], out: d.out, l };
}

/** Every ground door of a city, bucketed by where its clear ground lies. Built once per layout. */
function doorIndex(layout: CityLayout): Map<number, GroundDoor[]> {
	const got = indexes.get(layout);
	if (got) return got;
	const index = new Map<number, GroundDoor[]>();
	const reach = DOORWAY_DEPTH + DOORWAY_SIDE + 4;
	layout.buildings.forEach((_, id) => {
		for (const d of streetDoorsOf(layout, id)) {
			const g = ground(layout, d);
			if (!g) continue;
			const xs = [d.a[0], d.b[0]],
				zs = [d.a[1], d.b[1]];
			const c = (v: number) => Math.floor(v / CELL);
			for (let cx = c(Math.min(...xs) - reach); cx <= c(Math.max(...xs) + reach); cx++)
				for (let cz = c(Math.min(...zs) - reach); cz <= c(Math.max(...zs) + reach); cz++) {
					const k = key(cx, cz);
					const list = index.get(k);
					if (list) list.push(g);
					else index.set(k, [g]);
				}
		}
	});
	indexes.set(layout, index);
	return index;
}

/** How far (x, z) runs along a door from its first side, and out from its wall. */
function local(d: GroundDoor, x: number, z: number): [number, number] {
	const dx = x - d.a[0],
		dz = z - d.a[1];
	return [dx * d.u[0] + dz * d.u[1], dx * d.out[0] + dz * d.out[1]];
}

/** Does a circle of radius r at (x, z) reach the ground outside a doorway? */
function blocks(d: GroundDoor, x: number, z: number, r: number): boolean {
	const [s, o] = local(d, x, z);
	return s > -DOORWAY_SIDE - r && s < d.l + DOORWAY_SIDE + r && o > -r && o < DOORWAY_DEPTH + r;
}

/** The ground doors by (x, z): all whose way out comes within a few metres of it. */
export function doorwaysNear(layout: CityLayout, x: number, z: number): readonly GroundDoor[] {
	return doorIndex(layout).get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
}

/** The door whose way out a circle of radius r at (x, z) stands in, or null. */
export function doorwayAt(layout: CityLayout, x: number, z: number, r: number): GroundDoor | null {
	return doorwaysNear(layout, x, z).find((d) => blocks(d, x, z, r)) ?? null;
}

/**
 * Where to stand a circle of radius r meant for (x, z) clear of every
 * doorway: there if it blocks none, else slid along the facade past the
 * nearer side of the door it blocks (then the other side). Null when neither
 * side is clear.
 */
export function offDoorways(
	layout: CityLayout,
	x: number,
	z: number,
	r: number
): { x: number; z: number } | null {
	const d = doorwayAt(layout, x, z, r);
	if (!d) return { x, z };
	const [s] = local(d, x, z);
	const past = DOORWAY_SIDE + r + 0.1;
	const sides = s < d.l / 2 ? [-past - s, d.l + past - s] : [d.l + past - s, -past - s];
	for (const by of sides) {
		const nx = x + d.u[0] * by,
			nz = z + d.u[1] * by;
		if (!doorwayAt(layout, nx, nz, r)) return { x: nx, z: nz };
	}
	return null;
}
