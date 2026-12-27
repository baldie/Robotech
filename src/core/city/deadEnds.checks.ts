// The no-dead-end checks (#1065), shared by two test files (#472):
//
//   deadEnds.test.ts         one city, the graph over every building's doors
//                            and a sample of whole insides, in `npm run ci:fast`;
//   deadEnds.sweep.test.ts   several cities, every building's inside, in
//                            `npm test`, `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { interiorFor, streetDoorsOf, type StreetDoor } from './interior';
import type { CityLayout } from './layout';
import { storeyOpenings } from './openings';

/** A door's own key: its doorway, whichever side drew it. */
const doorway = (d: StreetDoor) => {
	const r = (v: number) => Math.round(v * 100);
	const [p, q] = [d.a, d.b].map((v) => `${r(v[0])},${r(v[1])}`).sort();
	return `${p}|${q}|${r(d.y0)}`;
};

/** Is (x, z) inside any building's ground part? */
const inAnyBuilding = (layout: CityLayout, x: number, z: number) =>
	layout.buildings.some((b) =>
		b.parts.some((p) => p.y0 < b.parts[0]!.y0 + 3 && x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1)
	);

/**
 * The walkable graph of a city (#1065), building by building: each enterable
 * building's ground floor a node, the outside one more. An edge a doorway:
 * a street or back door to the outside, a party-wall doorway to the
 * neighbour, a footbridge (#996) to the building at its far end. Each edge
 * carries one path, so a flow of two from a building to the outside is two
 * ways out that share no doorway.
 */
export interface WalkGraph {
	/** Building ids that a pilot can enter: those with a door. */
	readonly enterable: readonly number[];
	/** Doorways: [from, to, key]; `to` -1 is the outside. */
	readonly edges: readonly (readonly [number, number, string])[];
	/** Party doorways drawn on one side only, by key. */
	readonly lonely: readonly string[];
}

export function walkGraph(layout: CityLayout): WalkGraph {
	const doors = layout.buildings.map((_, id) => streetDoorsOf(layout, id));
	const edges: [number, number, string][] = [];
	const party = new Map<string, number[]>();
	doors.forEach((list, id) => {
		for (const d of list) {
			if (d.onto) continue;
			if (d.party !== undefined) {
				const k = doorway(d);
				party.set(k, [...(party.get(k) ?? []), id]);
			} else if (d.street) edges.push([id, -1, `${id}:${doorway(d)}`]);
		}
	});
	const lonely: string[] = [];
	for (const [k, ids] of party) {
		if (ids.length === 2) edges.push([ids[0]!, ids[1]!, k]);
		else lonely.push(k);
	}
	// A footbridge joins the buildings at its two ends, where both open onto it.
	const ends = new Map<number, number[]>();
	for (const o of storeyOpenings(layout)) {
		if (!doors[o.building]!.some((d) => d.onto?.index === o.onto.index)) continue;
		ends.set(o.onto.index, [...(ends.get(o.onto.index) ?? []), o.building]);
	}
	for (const [i, ids] of ends) if (ids.length === 2) edges.push([ids[0]!, ids[1]!, `bridge ${i}`]);
	const enterable = doors
		.map((list, id) => (list.length && !layout.buildings[id]!.depot ? id : -1))
		.filter((id) => id >= 0);
	return { enterable, edges, lonely };
}

/** How many ways out from `from` share no doorway, up to `cap`: unit-capacity augmenting paths. */
export function waysOut(g: WalkGraph, from: number, cap = 2): number {
	// Each doorway an undirected edge of capacity one: two arcs, with a flow on each.
	const adj = new Map<number, { to: number; e: number; dir: 1 | -1 }[]>();
	const link = (a: number, b: number, e: number, dir: 1 | -1) => {
		let l = adj.get(a);
		if (!l) adj.set(a, (l = []));
		l.push({ to: b, e, dir });
	};
	g.edges.forEach(([a, b], e) => {
		link(a, b, e, 1);
		link(b, a, e, -1);
	});
	const flow = new Float64Array(g.edges.length);
	let n = 0;
	while (n < cap) {
		const prev = new Map<number, { at: number; e: number; dir: 1 | -1 }>();
		const queue = [from];
		prev.set(from, { at: from, e: -1, dir: 1 });
		while (queue.length && !prev.has(-1)) {
			const at = queue.shift()!;
			for (const { to, e, dir } of adj.get(at) ?? []) {
				// Residual on an undirected unit edge: room along dir while its flow that way is under one.
				if (prev.has(to) || flow[e]! * dir >= 1) continue;
				prev.set(to, { at, e, dir });
				queue.push(to);
			}
		}
		if (!prev.has(-1)) break;
		for (let v = -1; v !== from;) {
			const p = prev.get(v)!;
			flow[p.e] = flow[p.e]! + p.dir;
			v = p.at;
		}
		n++;
	}
	return n;
}

/** A back door onto an alley too narrow for the usual 2.4 m of clear ground (#3315): a building stands in it. */
export const narrowBack = (layout: CityLayout, d: StreetDoor) =>
	!!d.back &&
	inAnyBuilding(
		layout,
		(d.a[0] + d.b[0]) / 2 + d.out[0] * 2.4,
		(d.a[1] + d.b[1]) / 2 + d.out[1] * 2.4
	);

/** Can a body (a pilot's 0.3 m radius and a hand) walk from outside door `d` to a street, between the buildings? */
export function reachesStreet(layout: CityLayout, d: StreetDoor): boolean {
	const step = 0.25,
		reach = 120,
		r = 0.4;
	const x0 = (d.a[0] + d.b[0]) / 2 + d.out[0] * 1,
		z0 = (d.a[1] + d.b[1]) / 2 + d.out[1] * 1;
	const walls = layout.buildings.flatMap((b) =>
		b.parts.filter(
			(p) =>
				p.y0 < b.parts[0]!.y0 + 3 &&
				p.x0 < x0 + reach &&
				p.x1 > x0 - reach &&
				p.z0 < z0 + reach &&
				p.z1 > z0 - reach
		)
	);
	const free = (x: number, z: number) =>
		!walls.some((p) => x > p.x0 - r && x < p.x1 + r && z > p.z0 - r && z < p.z1 + r);
	const onStreet = (x: number, z: number) =>
		layout.streets.some((s) => {
			const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
			return Math.abs(across - s.at) < s.width / 2 && along > s.from && along < s.to;
		});
	const n = Math.ceil(reach / step);
	const seen = new Set<string>(['0,0']);
	const queue: [number, number][] = [[0, 0]];
	if (!free(x0, z0)) return false;
	for (let at = queue.pop(); at; at = queue.pop()) {
		const [i, j] = at;
		if (onStreet(x0 + i * step, z0 + j * step)) return true;
		for (const [di, dj] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		] as const) {
			const k = `${i + di},${j + dj}`;
			if (Math.abs(i + di) > n || Math.abs(j + dj) > n || seen.has(k)) continue;
			seen.add(k);
			if (free(x0 + (i + di) * step, z0 + (j + dj) * step)) queue.push([i + di, j + dj]);
		}
	}
	return false;
}

/**
 * A city with buildings walled in by alleys of 2.0 to 2.45 m on every side but
 * the street (#3315), too narrow for the usual back door: each still gets a
 * second way out, one a pilot can follow to a street.
 */
export function narrowAlleyChecks(city: CityLayout): void {
	const narrow = city.buildings.flatMap((_, id) =>
		streetDoorsOf(city, id)
			.filter((d) => narrowBack(city, d))
			.map((d) => ({ id, d }))
	);

	deadEndChecks({ city, inside: [...new Set(narrow.map((n) => n.id))] });

	it('a back door onto a narrow alley is a last resort, and its alley leads to a street', () => {
		expect(narrow.length).toBeGreaterThan(0);
		for (const { id, d } of narrow) {
			expect(streetDoorsOf(city, id).length, `building ${id}'s doors`).toBe(2);
			expect(reachesStreet(city, d), `building ${id}'s alley`).toBe(true);
		}
	});
}

export interface DeadEndChecks {
	readonly city: CityLayout;
	/** The buildings whose whole insides are checked: every floor reaches the ground, every doorway is open. */
	readonly inside: readonly number[];
}

/** Registers the no-dead-end tests over a city. */
export function deadEndChecks({ city, inside }: DeadEndChecks): void {
	const graph = walkGraph(city);

	it('every enterable building has two ways out that share no doorway', () => {
		const dead = graph.enterable.filter((id) => waysOut(graph, id) < 2);
		expect(graph.enterable.length).toBeGreaterThan(100);
		expect(dead, `${dead.length} dead ends of ${graph.enterable.length}`).toEqual([]);
	});

	it('every party-wall doorway is cut from both sides', () => {
		expect(graph.lonely).toEqual([]);
		expect(graph.edges.some(([, to, k]) => to >= 0 && !k.startsWith('bridge'))).toBe(true);
	});

	it('every floor a pilot reaches has the stair down, and every doorway is open in its wall', () => {
		for (const id of inside) {
			const it = interiorFor(city, id);
			const levels = it.stair.levels;
			for (const f of it.floors)
				expect(
					levels.some((y) => Math.abs(y - f.y) < 1e-6),
					`building ${id} floor at ${f.y}`
				).toBe(true);
			const ground = it.floors[0]!;
			for (const d of it.doors.filter((d) => !d.onto)) {
				const w = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
				// A hole in the ground floor's perimeter where the door stands.
				const cut = ground.perimeter.some(
					(p) =>
						p.out[0] === d.out[0] &&
						p.out[1] === d.out[1] &&
						p.holes.some((h) => h.u1 - h.u0 >= w - 1e-6 && Math.abs(h.y0 - d.y0) < 0.01)
				);
				expect(cut, `building ${id} door ${doorway(d)}`).toBe(true);
				// A back door opens onto open ground, a party doorway into the neighbour.
				const mx = (d.a[0] + d.b[0]) / 2 + d.out[0] * 1.2,
					mz = (d.a[1] + d.b[1]) / 2 + d.out[1] * 1.2;
				if (d.back) expect(inAnyBuilding(city, mx, mz), `building ${id} back door`).toBe(false);
				if (d.party !== undefined) {
					const p = city.buildings[d.party]!.parts[0]!;
					expect(mx > p.x0 && mx < p.x1 && mz > p.z0 && mz < p.z1).toBe(true);
				}
			}
		}
	});
}
