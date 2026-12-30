/**
 * How an Invid Enforcer (#3426, ./enforcer) gets about: down the middle of the streets.
 * Too wide for the gaps between the houses, it goes from where it is to the nearest road,
 * along the roads, and stops on one. What is taller than it climbs over it goes round
 * (./openGround), and what it could not get past it does not try.
 *
 * Engine-free, nothing random: the same town gives the same way.
 */
import type { CityLayout, Street } from '../city/layout';
import { footprintOf } from '../city/ruin';
import { box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import { LAYER } from '../world/layers';
import { isGone, type World, type WorldBox } from '../world/world';
import { openGround, sameFallen, STANDS, type OpenGround, type Spot } from './openGround';

export const WAY = {
	/** Its middle keeps this far off what stands (m); what is no taller than `climb` it treads down or steps over. */
	ground: { body: 4.6, climb: 2.6 },
	/** A metre off the road costs it as much as this many on it. */
	off: 2,
	/** Spots along the roads it could stop at are this far apart (m). */
	every: 8
} as const;

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

interface Kept {
	readonly down: readonly number[];
	readonly key: string;
	/** How much had left the world as it was last looked at (`World.gone`). */
	readonly gone: number;
	readonly ground: OpenGround;
}
const grounds = new WeakMap<World, Kept>();
/**
 * The open ground as something its size has it, less the lamps and the posts, which go
 * down as it comes to them (city/street). Made again when a house comes down, or
 * something too tall for it to tread on has gone.
 */
export function enforcerGround(
	layout: CityLayout,
	world: World,
	fallen: (building: number) => boolean = () => false
): OpenGround {
	const kept = grounds.get(world);
	const gone = world.gone?.size ?? 0;
	if (kept && kept.gone === gone && sameFallen(layout.buildings.length, fallen, kept.down))
		return kept.ground;
	const down: number[] = [];
	for (let k = 0; k < layout.buildings.length; k++) if (fallen(k)) down.push(k);
	const houses = down.join();
	const tall = world.boxes.filter((e) => {
		if (!(e.layers & STANDS) || (e.layers & LAYER.POST) !== 0) return false;
		return !e.placement || e.box.center.y + reachOf(e.box).y > WAY.ground.climb;
	});
	const left = tall.flatMap((e, k) => (isGone(world, e) ? [k] : [])).join();
	const key = `${houses}:${left}`;
	if (kept?.key === key) {
		grounds.set(world, { ...kept, down, gone });
		return kept.ground;
	}
	const stands = world.boxes.filter((e) => !(e.layers & LAYER.POST) && !isGone(world, e));
	// A home's porch and its eaves too, which something smaller goes in under.
	const homes = layout.buildings.flatMap((b, building): WorldBox[] => {
		if (!b.prefab || down.includes(building)) return [];
		const { x0, x1, z0, z1 } = footprintOf(b);
		const top = Math.max(...b.parts.map((p) => p.y1));
		const half = { x: (x1 - x0) / 2, y: top / 2, z: (z1 - z0) / 2 };
		return [
			{
				box: box({ x: (x0 + x1) / 2, y: top / 2, z: (z0 + z1) / 2 }, half),
				layers: LAYER.BUILDING,
				building
			}
		];
	});
	const ground = openGround(layout, [...stands, ...homes], down, WAY.ground);
	grounds.set(world, { down, key, gone, ground });
	return ground;
}

/** The town's roads as it walks them. */
export interface Roads {
	/** Spots along the middle of them, `WAY.every` apart, crossings and ends among them. */
	readonly spots: readonly Spot[];
	/** The corners of its way from `a` to `b`, which is on a road, `b` the last: by the roads from the best place to get onto one. */
	route(a: Spot, b: Spot): Spot[];
}

const known = new WeakMap<CityLayout, Roads>();
export function roadsOf(layout: CityLayout): Roads {
	let roads = known.get(layout);
	if (!roads) known.set(layout, (roads = make(layout)));
	return roads;
}

function make({ streets }: CityLayout): Roads {
	const on = (r: Street, along: number): Spot =>
		r.axis === 'x' ? { x: along, z: r.at } : { x: r.at, z: along };
	const alongOf = (r: Street, p: Spot) => (r.axis === 'x' ? p.x : p.z);
	const nearest = (r: Street, p: Spot) => on(r, Math.min(r.to, Math.max(r.from, alongOf(r, p))));
	// Where each crosses the others, and its ends.
	const stops = streets.map((r) => {
		const crossed = streets.flatMap((o) =>
			o.axis !== r.axis && o.at >= r.from && o.at <= r.to && r.at >= o.from && r.at <= o.to
				? [o.at]
				: []
		);
		return [r.from, ...crossed, r.to].sort((a, b) => a - b);
	});
	const spots = streets.flatMap((r, k) =>
		stops[k]!.flatMap((from, i) => {
			const to = stops[k]![i + 1];
			if (to === undefined) return [on(r, from)];
			const n = Math.max(1, Math.round((to - from) / WAY.every));
			return Array.from({ length: n }, (_, j) => on(r, from + ((to - from) * j) / n));
		})
	);
	return {
		spots,
		route(a, b) {
			interface Node extends Spot {
				cost: number;
				back: Node | null;
				done: boolean;
			}
			const nodes: Node[] = [];
			const node = (p: Spot) => {
				let n = nodes.find((q) => apart(p, q) < 1e-6);
				if (!n) nodes.push((n = { ...p, cost: Infinity, back: null, done: false }));
				return n;
			};
			// Along each road: its crossings and ends, where it could be got onto, and where `b` is.
			const lanes = streets.map((r, k) => {
				const entry = node(nearest(r, a));
				entry.cost = Math.min(entry.cost, apart(entry, a) * WAY.off);
				const goal = apart(nearest(r, b), b) < 1e-6 ? [node(b)] : [];
				const all = new Set([...stops[k]!.map((t) => node(on(r, t))), entry, ...goal]);
				return [...all].sort((p, q) => alongOf(r, p) - alongOf(r, q));
			});
			const goal = node(b);
			for (;;) {
				const here = nodes.reduce<Node | null>(
					(best, n) => (!n.done && n.cost < (best?.cost ?? Infinity) ? n : best),
					null
				);
				if (!here || here === goal) break;
				here.done = true;
				for (const lane of lanes) {
					const k = lane.indexOf(here);
					if (k < 0) continue;
					for (const next of [lane[k - 1], lane[k + 1]]) {
						if (!next || here.cost + apart(here, next) >= next.cost) continue;
						next.cost = here.cost + apart(here, next);
						next.back = here;
					}
				}
			}
			const way: Spot[] = [];
			for (let n: Node | null = goal; n; n = n.back) way.unshift({ x: n.x, z: n.z });
			// Only where it turns.
			return way.filter((p, k) => {
				const [was, next] = [way[k - 1] ?? (apart(a, p) < 1e-6 ? null : undefined), way[k + 1]];
				if (was === null) return false;
				if (!was || !next) return true;
				const [ax, az] = [p.x - was.x, p.z - was.z];
				const [bx, bz] = [next.x - p.x, next.z - p.z];
				return Math.abs(ax * bz - az * bx) > 1e-6 || ax * bx + az * bz < 0;
			});
		}
	};
}
