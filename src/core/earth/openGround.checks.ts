// What `openFloor` is held to (#3414): the search spelt out, every line tried against every
// shape and nothing kept from one way to the next. The one the game runs is quicker, and must
// give the same ways to the last bit: a run has to come out the same on every device.
import type { Rect } from '../city/layout';
import {
	enters,
	grown,
	inside,
	lumpsOf,
	OPEN_GROUND,
	planShape,
	pushed,
	rectShape,
	type Floor,
	type OpenGround,
	type Reach,
	type Shape,
	type Spot
} from './openGround';
import { apart } from './scout.checks';
import type { Sky } from './scoutFly';

export function plainFloor({
	bounds,
	body,
	standing
}: Omit<Floor, 'height'>): Pick<OpenGround, 'free' | 'way' | 'straight' | 'out'> {
	const shaped = (by: number) =>
		standing.map((r) => (r.plan ? planShape(r.plan, by) : rectShape(grown(r, by))));
	const hard = shaped(body);
	const wide = shaped(body + OPEN_GROUND.clear);
	const lumps = lumpsOf(wide);
	const boundary = rectShape(bounds as Rect);
	const corners = wide.flatMap((s, k) =>
		s.corners
			.filter((c) => inside(boundary, c) && !wide.some((o) => inside(o, c)))
			.map((c) => ({ ...c, lump: lumps[k]! }))
	);
	const blocker = (a: Spot, b: Spot): number | null => {
		let best = Infinity;
		let hit: number | null = null;
		wide.forEach((s, k) => {
			const t = enters(s, a, b);
			if (t !== null && t < best) [best, hit] = [t, lumps[k]!];
		});
		return hit;
	};
	const bounded = (p: Spot): Spot => ({
		x: Math.min(Math.max(p.x, bounds.x0), bounds.x1),
		z: Math.min(Math.max(p.z, bounds.z0), bounds.z1)
	});
	const clear = (shapes: readonly Shape[], p: Spot, pad: number, reach?: Reach) =>
		pushed(shapes, p, pad, reach) ?? (reach && pushed(shapes, p, pad)) ?? p;
	const free = (p: Spot) => clear(wide, bounded(p), 1e-3);
	return {
		free,
		out: (p, reach) => clear(hard, bounded(p), 0, reach),
		straight: (a, b) => blocker(a, b) === null,
		way(from, to) {
			const [a, b] = [free(from), free(to)];
			const lead = a.x === from.x && a.z === from.z ? [] : [a];
			if (blocker(a, b) === null) return [...lead, b];
			const [START, GOAL] = [-1, -2];
			const at = (k: number): Spot => (k === START ? a : k === GOAL ? b : corners[k]!);
			const g = new Map([[START, 0]]);
			const back = new Map<number, number>();
			const open = new Set([START]);
			const done = new Set<number>();
			let nearest = START;
			for (let n = 0; open.size && n < OPEN_GROUND.most; n++) {
				let [best, least] = [START, Infinity];
				for (const k of open) {
					const f = g.get(k)! + apart(at(k), b);
					if (f < least) [least, best] = [f, k];
				}
				if (best === GOAL) break;
				open.delete(best);
				done.add(best);
				const here = at(best);
				if (apart(here, b) < apart(at(nearest), b)) nearest = best;
				const reach = (k: number) => {
					const cost = g.get(best)! + apart(here, at(k));
					if (done.has(k) || cost >= (g.get(k) ?? Infinity) - 1e-9) return;
					g.set(k, cost);
					back.set(k, best);
					open.add(k);
				};
				const first = blocker(here, b);
				if (first === null) {
					reach(GOAL);
					continue;
				}
				const met = [first];
				for (const lump of met)
					corners.forEach((c, k) => {
						if (c.lump !== lump || k === best) return;
						const other = blocker(here, c);
						if (other === null) reach(k);
						else if (!met.includes(other)) met.push(other);
					});
			}
			const out: Spot[] = [];
			for (let k = g.has(GOAL) ? GOAL : nearest; k !== START; k = back.get(k)!)
				out.unshift({ x: at(k).x, z: at(k).z });
			return [...lead, ...out];
		}
	};
}

/** `Sky.over`, every solid of it tried. */
export function plainOver({ ground, solids }: Sky, a: Spot, b: Spot): number {
	const d = apart(a, b);
	const n = Math.ceil(d / 2);
	const along = Array.from({ length: n + 1 }, (_, k) => {
		const share = n ? k / n : 0;
		return ground.height(a.x + (b.x - a.x) * share, a.z + (b.z - a.z) * share);
	});
	const met = solids.filter(
		({ shape: s }) => inside(s, a) || inside(s, b) || (d > 1e-6 && enters(s, a, b) !== null)
	);
	return Math.max(...along, ...met.map((s) => s.top));
}
