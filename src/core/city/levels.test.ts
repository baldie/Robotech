import { describe, expect, it } from 'vitest';
import { cityProxies, citySpawn } from './biome';
import { parkedCars } from './dressing';
import { GROUND, interiorFor } from './interior';
import { cityLayout, GUARDIAN_HEIGHT } from './layout';
import {
	CLEARANCE,
	groundAt,
	levelsOf,
	macrossCity,
	stairOf,
	TERRACE_RISE,
	TRAM,
	tramPylons
} from './levels';
import { city, flat, flatBridges, levelsChecks } from './levels.checks';
import { tramState } from './trams';

describe('macrossCity with levels (#297)', () => {
	// Four cities; levels.sweep.test.ts has the first sixteen.
	levelsChecks([city, ...[2, 5, 12].map((seed) => macrossCity(seed))]);

	it('is the flat street grid built up: the same streets and lots', () => {
		expect(macrossCity(7)).toEqual(city);
		expect(city.streets).toEqual(flat.streets);
		expect(city.buildings.map((b) => b.lot)).toEqual(flat.buildings.map((b) => b.lot));
		expect(flat.levels).toBeUndefined();
	});

	it('stands buildings and their clutter on their terrace, doors at its level', () => {
		const lifted = city.buildings.map((b, i) => ({ b, i })).filter(({ b }) => b.parts[0]!.y0 > 0);
		expect(lifted.length).toBeGreaterThan(5);
		for (const { b, i } of lifted) {
			const g = groundAt(city, (b.lot.x0 + b.lot.x1) / 2, (b.lot.z0 + b.lot.z1) / 2);
			expect(b.parts[0]!.y0).toBe(g);
			for (let k = 1; k < b.parts.length; k++)
				expect(b.parts[k]!.y0).toBeCloseTo(b.parts[k - 1]!.y1, 6);
			const inside = interiorFor(city, i);
			expect(inside.floors[0]!.y).toBeCloseTo(g + GROUND, 6);
			// Its street doors: a door up a storey onto a footbridge (#996) is on its deck.
			for (const d of inside.doors.filter((d) => !d.onto)) expect(d.y0).toBeCloseTo(g + GROUND, 6);
		}
		// Each building's interior is the flat city's, raised onto its terrace.
		const { i } = lifted[0]!;
		const raised = interiorFor(city, i);
		const low = interiorFor(flat, i);
		expect(raised.floors.length).toBe(low.floors.length);
		expect(raised.floors[0]!.y - low.floors[0]!.y).toBeCloseTo(TERRACE_RISE, 6);
		// Street clutter stands on whatever is under it (roof props sit higher, on their roofs).
		const off = city.props.filter((p) => {
			const g = groundAt(city, p.x, p.z);
			return p.y < g - 1e-6 || (p.y > 0.01 && p.y < g - 1e-6);
		});
		expect(off).toEqual([]);
		const flatProps = new Set(
			flat.props.filter((p) => p.y === 0).map((p) => `${p.kind}${p.x},${p.z}`)
		);
		const unlifted = city.props.filter(
			(p) =>
				flatProps.has(`${p.kind}${p.x},${p.z}`) && Math.abs(p.y - groundAt(city, p.x, p.z)) > 1e-6
		);
		expect(unlifted).toEqual([]);
	});

	it('shuttles its train between the stations: waits at each, never past the ends, never over its speed', () => {
		const t = levelsOf(city).tram!;
		const stops = t.stations.map((s) => (s.x0 + s.x1) / 2);
		const trainAt = (t: Parameters<typeof tramState>[0], s: number) => tramState(t, 0, s).x;
		expect(trainAt(t, 0)).toBe(stops[0]);
		expect(trainAt(t, TRAM.dwell - 0.1)).toBe(stops[0]);
		let was = trainAt(t, 0);
		const seen = new Set<number>();
		let lo = Infinity,
			hi = -Infinity,
			fastest = 0;
		for (let s = 0; s < 1200; s += 0.25) {
			const x = trainAt(t, s);
			lo = Math.min(lo, x);
			hi = Math.max(hi, x);
			fastest = Math.max(fastest, Math.abs(x - was) / 0.25);
			for (const stop of stops) if (Math.abs(x - stop) < 1e-6) seen.add(stop);
			was = x;
		}
		expect(seen.size).toBe(stops.length);
		expect(lo).toBeGreaterThanOrEqual(stops[0]! - 1e-6);
		expect(hi).toBeLessThanOrEqual(stops.at(-1)! + 1e-6);
		expect(fastest).toBeLessThanOrEqual(TRAM.speed + 1e-6);
	});

	it('gives the collision a box for every terrace, ramp step, road bridge and the tram’s beam, pylons, stations and stairs', () => {
		const lv = levelsOf(city);
		// Without the hold's dressing (#670), which differs city to city.
		const boxes = cityProxies(city, [], { holdDress: false });
		const plain = cityProxies(cityLayout(7), [], { holdDress: false });
		const steps = lv.ramps.reduce((n, r) => n + Math.ceil((r.y1 - r.y0) / r.riser - 1e-9), 0);
		// Each station with its stair (#932): its steps, landings and posts.
		const stairs = (lv.tram?.stations ?? []).reduce((n, s) => {
			const p = stairOf(lv.tram!, s);
			return n + p.steps.length + p.landings.length + p.posts.length;
		}, 0);
		// Two beams (#1016), a column and a head for each pylon, each station's island and canopy.
		const tram = lv.tram
			? 2 + 2 * tramPylons(lv.tram).length + 2 * lv.tram.stations.length + stairs
			: 0;
		const bridges = city.bridges.length - flatBridges(7);
		// The cars differ too: one on every road bridge (#322), and the stopped ones on streets a ramp is not built into (#331).
		const cars = parkedCars(city).length - parkedCars(cityLayout(7)).length;
		expect(boxes.length - plain.length).toBe(
			lv.terraces.length + steps + lv.overpasses.length + tram + bridges + cars
		);
		expect(GUARDIAN_HEIGHT).toBeLessThan(CLEARANCE);
	});

	it('has capture poses at a road ramp, down a cut, along the tram and over a bridge, clear of every box', () => {
		const boxes = cityProxies(city);
		for (const at of ['levels', 'cut', 'tram', 'bridge']) {
			const p = citySpawn(city, `?at=${at}`).position;
			expect(p.y, at).toBeGreaterThan(TERRACE_RISE + 7);
			const inside = boxes.some(
				(b) =>
					Math.abs(p.x - b.center.x) < b.half.x + 7 &&
					Math.abs(p.y - b.center.y) < b.half.y + 7 &&
					Math.abs(p.z - b.center.z) < b.half.z + 7 &&
					!(b.half.x > 500 && b.half.y > 25)
			);
			expect(inside, at).toBe(false);
		}
	});
});
