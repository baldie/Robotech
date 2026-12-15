import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { closedEdges, edgeKey } from '../city/ways';
import type { Vec3 } from '../math';
import { cassetteSites } from './sites';
import { holdPoint } from './cassette';
import {
	alongRoute,
	clearLine,
	routeLength,
	songRoute,
	roofTops,
	songRunEnabled,
	type StreetGraph,
	type Tops
} from './songRun';

// A 3 x 3 grid of streets 100 m apart, a building filling each block inside 15 m of its streets.
const grid: StreetGraph = { xs: [0, 100, 200], zs: [0, 100, 200] };
const inBlock = (v: number) => {
	const m = ((v % 100) + 100) % 100;
	return m > 15 && m < 85;
};
const blocks: Tops = (x, z) =>
	inBlock(x) && inBlock(z) && x > 0 && x < 200 && z > 0 && z < 200 ? 30 : 0;
const p = (x: number, z: number, y = 0): Vec3 => ({ x, y, z });

/** Every leg of the run, from `from`, crosses no building. */
function allClear(from: Vec3, route: readonly Vec3[], tops: Tops) {
	let a = from;
	for (const b of route) {
		expect(clearLine(a, b, tops, 1), `(${a.x},${a.z}) -> (${b.x},${b.z})`).toBe(true);
		a = b;
	}
}

describe('the song run (#892)', () => {
	it('is on unless ?songrun=off', () => {
		expect(songRunEnabled('')).toBe(true);
		expect(songRunEnabled('?songrun=off')).toBe(false);
		expect(songRunEnabled('?songrun=0')).toBe(false);
		expect(songRunEnabled('?songrun=on')).toBe(true);
	});

	it('runs straight when nothing stands between', () => {
		expect(songRoute(grid, p(10, 0), p(90, 0, 8), blocks)).toEqual([p(90, 0, 8)]);
	});

	it('goes round the block, along the streets, never across it', () => {
		const from = p(50, 0);
		const to = p(150, 200, 8);
		const route = songRoute(grid, from, to, blocks, 4, 0);
		allClear(from, route, blocks);
		expect(route.at(-1)).toEqual(to);
		// Turning at the junctions: every corner is an intersection.
		for (const c of route.slice(0, -1)) {
			expect(grid.xs).toContain(c.x);
			expect(grid.zs).toContain(c.z);
			expect(c.y).toBe(8);
		}
		// The shortest way on the streets: 50 + 200 + 50.
		expect(routeLength(from, route)).toBeCloseTo(300, 6);
	});

	it('never runs past the last corner and doubles back', () => {
		const from = p(0, 50);
		const to = p(140, 100);
		const route = songRoute(grid, from, to, blocks, 4, 0);
		allClear(from, route, blocks);
		expect(routeLength(from, route)).toBeCloseTo(50 + 140, 6);
	});

	it('goes round a run a superblock built over', () => {
		const open = songRoute(grid, p(0, 100), p(100, 100), blocks);
		expect(open).toEqual([p(100, 100)]);
		// The run of z = 100 between x = 0 and x = 100 is closed (i 0 -> 1 at j 1).
		const shut = new Set<number>([edgeKey(0, 1, 1, 1)]);
		// Built over: the straight run is a building too.
		const walled: Tops = (x, z) => (x > 15 && x < 85 && z > 15 && z < 185 ? 30 : blocks(x, z));
		const g = { ...grid, closed: shut };
		const route = songRoute(g, p(0, 100), p(100, 100), walled, 4, 0);
		allClear(p(0, 100), route, walled);
		expect(routeLength(p(0, 100), route)).toBeGreaterThan(100);
	});

	it('keeps to one side of the street, off its centre line and its median', () => {
		const from = p(50, 0);
		const to = p(150, 200, 8);
		const route = songRoute(grid, from, to, blocks);
		allClear(from, route, blocks);
		for (const c of route.slice(0, -1)) {
			// Off both centre lines it turns between, by the lane.
			const dx = Math.min(...grid.xs.map((x) => Math.abs(c.x - x)));
			const dz = Math.min(...grid.zs.map((z) => Math.abs(c.z - z)));
			expect(dx).toBeCloseTo(9, 6);
			expect(dz).toBeCloseTo(9, 6);
		}
	});

	it('steps along its route at a steady pace, facing the way it runs', () => {
		const from = p(0, 0);
		const route = [p(100, 0), p(100, 50)];
		expect(alongRoute(from, route, 30)).toEqual({ at: p(30, 0), heading: p(1, 0) });
		expect(alongRoute(from, route, 120)).toEqual({ at: p(100, 20), heading: p(0, 1) });
		expect(alongRoute(from, route, 999).at).toEqual(p(100, 50));
	});

	it('reaches the stereo on the streets of the real city, round its buildings', () => {
		const layout = macrossCity(7);
		const s = cassetteSites(layout)!;
		const along = (axis: 'x' | 'z') =>
			layout.streets
				.filter((st) => st.axis === axis)
				.map((st) => st.at)
				.sort((a, b) => a - b);
		const xs = along('z'),
			zs = along('x');
		const g: StreetGraph = { xs, zs, closed: closedEdges(layout, xs, zs) };
		const tops: Tops = (x, z) => {
			let top = 0;
			for (const b of layout.buildings) {
				const l = b.lot;
				if (x < l.x0 || x > l.x1 || z < l.z0 || z > l.z1) continue;
				for (const part of b.parts) top = Math.max(top, part.y1);
			}
			return top;
		};
		const hold = holdPoint(s.stereos[0]!, 0);
		// From four intersections round the city, far from the shop.
		const starts = [
			p(xs[0]!, zs[0]!),
			p(xs.at(-1)!, zs[0]!),
			p(xs[0]!, zs.at(-1)!),
			p(xs.at(-1)!, zs.at(-1)!)
		];
		for (const from of starts) {
			const route = songRoute(g, from, hold, tops);
			expect(route.at(-1)).toEqual(hold);
			allClear(from, route, tops);
			// On the streets, not as the crow flies over the roofs: no shorter than that.
			expect(routeLength(from, route)).toBeGreaterThanOrEqual(
				Math.hypot(hold.x - from.x, hold.z - from.z) - 1e-6
			);
		}
	});
	it('looks roofs up by cell, the same as sweeping every building', () => {
		const layout = macrossCity(7);
		const sweep: Tops = (x, z) => {
			let top = 0;
			for (const b of layout.buildings) {
				const l = b.lot;
				if (x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1)
					for (const part of b.parts) top = Math.max(top, part.y1);
			}
			return top;
		};
		const fast = roofTops(layout.buildings);
		for (let k = 0; k < 2000; k++) {
			const x = ((k * 7919) % 2400) - 1200 + 0.37;
			const z = ((k * 104729) % 1600) - 800 + 0.61;
			expect(fast(x, z)).toBe(sweep(x, z));
		}
	});
});
