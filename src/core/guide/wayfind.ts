/**
 * Street routes (#1150): a foe finds its way by the streets, not by compass.
 * David, 2026-12-12: the foes should "do some pathfinding to where the noise is".
 *
 * A foe walks the street grid from one intersection to the next (guide/roam),
 * and till now it chose the next by which lay nearest its goal as the crow
 * flies. Round a superblock (#664: runs of street built over) or the hull
 * (#672) the nearest intersection can be a dead end, or the wrong side of a
 * closed run, so a foe that had heard you walked past its turn and circled.
 *
 * Now every "go there" (a sound it heard, where it lost you, a hunt, its
 * prowl back toward you) ranks an intersection by the metres of street from
 * it to the goal: a shortest-path field over the same graph, from the
 * goal's intersection, worked out once per goal intersection and kept.
 *
 * A foe at an intersection does not turn straight back (guide/roam `choose`),
 * so the streets on from it are ranked by the shortest way that does not
 * come back through where it stands: ranked by the plain field, a foe that
 * had passed its goal took the shortest street on, and the next, away for
 * good. When no street on leads there at all, it does turn back.
 *
 * Nothing about how well a unit type uses its way changes (guide/skill): the
 * grunt still plods on to the next intersection before it turns, hears less
 * far and gives up sooner. This is a body skill, the same for all.
 *
 * Engine-free and deterministic. Standard; `?foepath=off` is the kill switch
 * (`sim`: it changes the rules).
 */
import { edgeKey } from '../city/ways';

/** The street grid, as guide/roam's `RoamWorld` keeps it. */
export interface Streets {
	readonly xs: readonly number[];
	readonly zs: readonly number[];
	readonly closed?: ReadonlySet<number>;
}

/** `?foepath=off` (#1150): the kill switch; a foe picks its way as the crow flies. On otherwise. */
export function routesEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('foepath')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

const FIELDS = new WeakMap<Streets, Map<number, Float64Array>>();

/** Fields kept for one grid before they are dropped and made again as asked for. */
const KEPT = 512;

/**
 * Metres of street from every intersection to (`i`, `j`), by the shortest
 * way: index `a * zs.length + b` for the intersection (`a`, `b`); Infinity
 * where no street leads. With `not`, by the shortest way that does not pass
 * through that intersection: what a foe standing at it, which will not turn
 * straight back, has left. Worked out once for each goal and kept with the grid.
 */
export function streetField(
	g: Streets,
	i: number,
	j: number,
	not?: { readonly i: number; readonly j: number }
): Float64Array {
	let made = FIELDS.get(g);
	if (!made) {
		made = new Map();
		FIELDS.set(g, made);
	}
	const nz = g.zs.length;
	const nx = g.xs.length;
	const total = nx * nz;
	const goal = i * nz + j;
	const shut = not ? not.i * nz + not.j : -1;
	const key = goal * (total + 1) + shut + 1;
	const got = made.get(key);
	if (got) return got;
	const dist = new Float64Array(total).fill(Infinity);
	const done = new Uint8Array(total);
	if (shut >= 0) done[shut] = 1;
	if (goal !== shut) dist[goal] = 0;
	// Dijkstra, the plain way: a city has a couple of hundred intersections.
	for (;;) {
		let u = -1;
		for (let n = 0; n < total; n++) if (!done[n] && (u < 0 || dist[n]! < dist[u]!)) u = n;
		if (u < 0 || dist[u] === Infinity) break;
		done[u] = 1;
		const a = Math.floor(u / nz);
		const b = u % nz;
		const step = (a2: number, b2: number) => {
			if (a2 < 0 || b2 < 0 || a2 >= nx || b2 >= nz) return;
			const v = a2 * nz + b2;
			if (v === shut || g.closed?.has(edgeKey(a, b, a2, b2))) return;
			const d = dist[u]! + Math.abs(g.xs[a2]! - g.xs[a]!) + Math.abs(g.zs[b2]! - g.zs[b]!);
			if (d < dist[v]!) dist[v] = d;
		};
		step(a - 1, b);
		step(a + 1, b);
		step(a, b - 1);
		step(a, b + 1);
	}
	if (made.size >= KEPT) made.clear();
	made.set(key, dist);
	return dist;
}

/** Metres of street from the intersection (`i`, `j`) to the goal a field was made for. */
export const streetsTo = (g: Streets, field: Float64Array, i: number, j: number): number =>
	field[i * g.zs.length + j]!;
