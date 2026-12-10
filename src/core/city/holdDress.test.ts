import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { WALL_BREACH, wallBreach } from '../arrival/wall';
import { CITY, PILASTER, WINDOW_DEPTH } from './layout';
import { macrossCity } from './levels';
import {
	HOLD_DRESS,
	holdDress,
	holdDressSolids,
	holdWalls,
	onWall,
	pickHoldDress,
	wallBoxExtent,
	wallPipeExtent,
	type Extent
} from './holdDress';

const city = macrossCity(5);
const dress = holdDress(city);
const roof = CITY.ceiling - CITY.girderDepth;
const overlaps = (a: Extent, b: Extent) =>
	a.x1 > b.x0 && a.x0 < b.x1 && a.y1 > b.y0 && a.y0 < b.y1 && a.z1 > b.z0 && a.z0 < b.z1;
const wallExtents = (d = dress) => [
	...d.wallBoxes.map((b) => ({ b, e: wallBoxExtent(d.walls[b.wall]!, b) })),
	...d.wallPipes.map((b) => ({ b, e: wallPipeExtent(d.walls[b.wall]!, b) }))
];

describe('the hold dressing (#670)', () => {
	it('is standard, with ?holddress=off the kill switch', () => {
		expect(pickHoldDress('')).toBe(true);
		expect(pickHoldDress('?holddress=on')).toBe(true);
		expect(pickHoldDress('?holddress=off')).toBe(false);
		expect(pickHoldDress('?holddress=0')).toBe(false);
	});

	it("follows the city's seed: the same city, the same hold; a new one, a new hold", () => {
		expect(holdDress(macrossCity(5))).toEqual(dress);
		expect(holdDress(macrossCity(6))).not.toEqual(dress);
	});

	it('runs its walls along the end wall and both long walls, each looking into the hold', () => {
		const walls = holdWalls();
		expect(walls.map((w) => w.name)).toEqual(['end', 'south', 'north']);
		for (const w of walls) {
			const mid = onWall(w, w.length / 2, 10);
			expect(mid.x).toBeGreaterThan(CITY.x0);
			expect(mid.x).toBeLessThan(CITY.x1 - WINDOW_DEPTH);
			expect(mid.z).toBeGreaterThan(CITY.z0);
			expect(mid.z).toBeLessThan(CITY.z1);
		}
	});

	it('dresses every wall: buttresses, pipes, power gear, and lights on none of them', () => {
		for (let wi = 0; wi < 3; wi++) {
			const kinds = new Set(dress.wallBoxes.filter((b) => b.wall === wi).map((b) => b.kind));
			for (const k of ['buttress', 'housing', 'junction', 'tray'] as const)
				expect(kinds).toContain(k);
			expect(dress.wallPipes.some((p) => p.wall === wi && p.upright)).toBe(true);
		}
		expect(dress.wallBoxes.some((b) => b.kind === 'transformer')).toBe(true);
		expect(dress.wallBoxes.some((b) => b.kind === 'hatch')).toBe(true);
	});

	it('keeps every wall piece inside the hold, up to the ceiling, and at the street no deeper than the pilasters', () => {
		for (const { b, e } of wallExtents()) {
			expect(e.x0).toBeGreaterThanOrEqual(CITY.x0 - 1e-6);
			expect(e.x1).toBeLessThanOrEqual(CITY.x1 - WINDOW_DEPTH + 1e-6);
			expect(e.z0).toBeGreaterThanOrEqual(CITY.z0 - 1e-6);
			expect(e.z1).toBeLessThanOrEqual(CITY.z1 + 1e-6);
			expect(e.y0).toBeGreaterThanOrEqual(0);
			expect(e.y1).toBeLessThanOrEqual(CITY.ceiling + 1e-6);
			const depth = Math.min(e.x1 - e.x0, e.z1 - e.z0);
			if (b.wall === 0 || e.y0 < 30) expect(depth).toBeLessThanOrEqual(PILASTER.depth + 4.5);
		}
	});

	it('keeps the way in, and the air in front of it, clear (#594)', () => {
		const door = wallBreach(city);
		const clear: Extent = {
			x0: CITY.x0,
			x1: CITY.x0 + 40,
			y0: door.hole.y - WALL_BREACH.half.y - 10,
			y1: CITY.ceiling,
			z0: door.hole.z - WALL_BREACH.half.z - 10,
			z1: door.hole.z + WALL_BREACH.half.z + 10
		};
		for (const { e } of wallExtents()) expect(overlaps(e, clear)).toBe(false);
	});

	it('leaves the highway its way out through the wall (#243)', () => {
		for (const seed of [5, 11, 29]) {
			const l = macrossCity(seed);
			const hw = l.highway!;
			const d = holdDress(l);
			for (const s of hw.spans)
				for (const k of [-0.5, 0.5]) {
					const x = s.x + Math.sin(s.yaw) * s.length * k;
					const z = s.z + Math.cos(s.yaw) * s.length * k;
					const deck: Extent = {
						x0: x - hw.width / 2,
						x1: x + hw.width / 2,
						y0: 0,
						y1: hw.y + 2,
						z0: z - hw.width / 2,
						z1: z + hw.width / 2
					};
					for (const { e } of wallExtents(d)) expect(overlaps(e, deck)).toBe(false);
				}
		}
	});

	it('cuts the ceiling into bays that cover it exactly, with lights of every kind and dark stretches', () => {
		const area = dress.bays.reduce((a, b) => a + (b.x1 - b.x0) * (b.z1 - b.z0), 0);
		expect(area).toBeCloseTo((CITY.x1 - CITY.x0) * (CITY.z1 - CITY.z0), 3);
		const lights = new Set(dress.bays.map((b) => b.light));
		expect([...lights].sort()).toEqual(['dark', 'panels', 'rounds', 'strips']);
	});

	it('hangs pipes, housings, slabs, beams and round forms, none lower than its limit', () => {
		expect(dress.pipes.filter((p) => p.axis === 'x').length).toBeGreaterThanOrEqual(
			HOLD_DRESS.runsAlong[0] * 2
		);
		expect(dress.pipes.some((p) => p.axis === 'z')).toBe(true);
		for (const k of ['slab', 'housing'] as const)
			expect(dress.boxes.some((b) => b.kind === k)).toBe(true);
		expect(dress.rounds.length).toBeGreaterThanOrEqual(HOLD_DRESS.rounds[0] - 4);
		for (const b of dress.boxes)
			expect(b.y0).toBeGreaterThanOrEqual(CITY.ceiling - HOLD_DRESS.maxDrop);
		for (const r of dress.rounds) expect(r.y0).toBeGreaterThanOrEqual(roof);
		for (const p of dress.pipes) expect(p.y - p.r).toBeGreaterThanOrEqual(roof);
		// Some hang below the girders: the ceiling has depth.
		expect(dress.boxes.some((b) => b.y0 < roof)).toBe(true);
	});

	it("hangs nothing over the ceiling's hole (#215), nor deep in the way in's flight (#594)", () => {
		const hole = ceilingBreach(city);
		const door = wallBreach(city);
		for (const b of dress.boxes) {
			const over =
				b.x1 > hole.hole.x - hole.half.x &&
				b.x0 < hole.hole.x + hole.half.x &&
				b.z1 > hole.hole.z - hole.half.z &&
				b.z0 < hole.hole.z + hole.half.z;
			expect(over).toBe(false);
			if (b.y0 < roof) {
				const inFlight =
					b.x0 < CITY.x0 + 700 && b.z1 > door.hole.z - 140 && b.z0 < door.hole.z + 140;
				expect(inFlight).toBe(false);
			}
		}
		for (const p of dress.pipes)
			if (p.axis === 'x' && Math.abs(p.at - hole.hole.z) < hole.half.z)
				expect(p.from).toBeGreaterThan(hole.hole.x + hole.half.x);
	});

	it('makes solid every wall piece but the small fittings, and whatever hangs below the girders (#295)', () => {
		const solids = holdDressSolids(dress);
		const big = dress.wallBoxes.filter((b) => b.kind !== 'junction' && b.kind !== 'hatch');
		const deep =
			dress.boxes.filter((b) => b.y0 < roof).length +
			dress.rounds.filter((r) => r.y0 < roof).length;
		expect(solids).toHaveLength(big.length + dress.wallPipes.length + deep);
		for (const s of solids) expect(s.y1).toBeGreaterThan(s.y0);
	});
});
