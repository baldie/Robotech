import { tramState } from './trams';
import { describe, expect, it } from 'vitest';
import { arrivalRoute, ARRIVAL } from '../arrival/arrival';
import { ceilingBreach } from '../arrival/ceiling';
import { wallBreach } from '../arrival/wall';
import { pointAt } from '../mission/path';
import { cityProxies, citySpawn } from './biome';
import { parkedCars } from './dressing';
import { interiorFor, GROUND } from './interior';
import { AIRSPACE, CITY, cityLayout, GUARDIAN_HEIGHT, type CityLayout, type Rect } from './layout';
import {
	CLEARANCE,
	groundAt,
	levelsOf,
	macrossCity,
	stairOf,
	TERRACE_RISE,
	TRAM,
	tramPylons,
	type Ramp,
	type Terrace
} from './levels';

/** Macross City built up over itself (#297), standard since David's call of 2026-12-09. */
const SEEDS = Array.from({ length: 16 }, (_, i) => i);
const cities = SEEDS.map((seed) => macrossCity(seed));
const city = cities[7]!;
const flat = cityLayout(7);

const overlaps = (a: Rect, b: Rect, slack = 0) =>
	a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.z0 < b.z1 - slack && b.z0 < a.z1 - slack;
const crossings = (layout: CityLayout): Rect[] => {
	const along = layout.streets.filter((s) => s.axis === 'x');
	const across = layout.streets.filter((s) => s.axis === 'z');
	return along.flatMap((a) =>
		across.map((c) => ({
			x0: c.at - c.width / 2,
			x1: c.at + c.width / 2,
			z0: a.at - a.width / 2,
			z1: a.at + a.width / 2
		}))
	);
};

describe('macrossCity with levels (#297)', () => {
	it('is the flat street grid built up: the same streets and lots', () => {
		expect(macrossCity(7)).toEqual(city);
		expect(city.streets).toEqual(flat.streets);
		expect(city.buildings.map((b) => b.lot)).toEqual(flat.buildings.map((b) => b.lot));
		expect(flat.levels).toBeUndefined();
	});

	it('raises districts, decks parks and plazas, and gives every one a way up, on every seed', () => {
		for (const c of cities) {
			const lv = levelsOf(c);
			const where = `seed ${c.seed}`;
			expect(lv.terraces.filter((t) => t.kind === 'district').length, where).toBeGreaterThanOrEqual(
				2
			);
			expect(lv.terraces.filter((t) => t.kind === 'deck').length, where).toBeGreaterThanOrEqual(1);
			expect(lv.ramps.filter((r) => r.kind === 'road').length, where).toBeGreaterThanOrEqual(1);
			expect(lv.overpasses.length, where).toBeGreaterThanOrEqual(1);
			// Every terrace has a ramp or stairs, or a road bridge to one that has.
			const ways = (t: Terrace) =>
				lv.ramps.filter((r) => Math.abs(r[r.wall] - t[opposite(r.wall)]) < 0.01 && touches(r, t));
			const linked = (a: Terrace, b: Terrace) =>
				lv.overpasses.some((o) => touches(o, a) && touches(o, b));
			for (const t of lv.terraces) {
				expect(t.y, where).toBeGreaterThanOrEqual(4);
				expect(t.y, where).toBeLessThanOrEqual(8);
				for (const r of ways(t)) expect(r.y1, where).toBe(t.y);
				const seen = new Set([t]);
				const queue = [t];
				let reached = false;
				while (queue.length && !reached) {
					const u = queue.pop()!;
					if (ways(u).length) reached = true;
					for (const v of lv.terraces)
						if (!seen.has(v) && v.y === u.y && linked(u, v)) {
							seen.add(v);
							queue.push(v);
						}
				}
				expect(reached, `${where}: a terrace with no way up`).toBe(true);
			}
		}
	});

	it('leaves the cuts between a district’s blocks at street level, a road bridge across each', () => {
		for (const c of cities) {
			const lv = levelsOf(c);
			for (const o of lv.overpasses) {
				expect(o.y).toBe(TERRACE_RISE);
				// Both ends on a terrace, over a street, which stays at street level.
				const ends =
					o.axis === 'x'
						? [
								[o.x0 - 1, (o.z0 + o.z1) / 2],
								[o.x1 + 1, (o.z0 + o.z1) / 2]
							]
						: [
								[(o.x0 + o.x1) / 2, o.z0 - 1],
								[(o.x0 + o.x1) / 2, o.z1 + 1]
							];
				for (const [x, z] of ends) expect(groundAt(c, x!, z!)).toBe(TERRACE_RISE);
				expect(groundAt(c, (o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2)).toBe(0);
			}
		}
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

	it('puts every ramp and flight in a street or on a sidewalk, off the crossings, clear of cars and buildings', () => {
		const bad: string[] = [];
		for (const c of cities) {
			const lv = levelsOf(c);
			const cross = crossings(c);
			const parts = c.buildings.flatMap((b) => b.parts);
			const ground = c.props.filter((p) => p.y < 0.01);
			for (const r of lv.ramps) {
				const at = `seed ${c.seed} ramp ${Math.round(r.x0)},${Math.round(r.z0)}`;
				if (cross.some((x) => overlaps(r, x, 0.01))) bad.push(`${at}: in a crossing`);
				if (parts.some((p) => overlaps(r, p, 0.01))) bad.push(`${at}: in a building`);
				if (lv.terraces.some((t) => overlaps(r, t, 0.01))) bad.push(`${at}: in a terrace`);
				for (const p of ground)
					if (p.x > r.x0 - 0.5 && p.x < r.x1 + 0.5 && p.z > r.z0 - 0.5 && p.z < r.z1 + 0.5)
						bad.push(`${at}: a ${p.kind} on it`);
				if (lv.ramps.some((o) => o !== r && overlaps(r, o))) bad.push(`${at}: on another`);
			}
		}
		expect(bad).toEqual([]);
	});

	it('keeps raised districts off the boulevard, the highway and the arrival end of the hold', () => {
		for (const c of cities) {
			const boulevard = c.streets.find((s) => s.median > 0)!;
			for (const t of levelsOf(c).terraces.filter((t) => t.kind === 'district')) {
				expect(t.x0).toBeGreaterThan(CITY.x0 + 350);
				expect(
					Math.min(Math.abs(t.z0 - boulevard.at), Math.abs(t.z1 - boulevard.at))
				).toBeGreaterThan(boulevard.width / 2 + 1);
			}
		}
	});

	it('spans more streets than the flat city, every footbridge at #243’s clearance', () => {
		let more = 0;
		for (const c of cities) {
			const plain = cityLayout(c.seed);
			if (c.bridges.length + levelsOf(c).overpasses.length > plain.bridges.length) more++;
			for (const b of c.bridges) expect(b.y - 1.2).toBeGreaterThanOrEqual(CLEARANCE);
		}
		expect(more).toBeGreaterThanOrEqual(SEEDS.length - 1);
	});

	it('runs a tram along a good part of the city, high enough to fly and walk under', () => {
		const withTram = cities.filter((c) => levelsOf(c).tram);
		expect(withTram.length).toBeGreaterThanOrEqual(SEEDS.length - 1);
		for (const c of withTram) {
			const t = levelsOf(c).tram!;
			expect(t.x1 - t.x0).toBeGreaterThan(800);
			expect(t.y - TRAM.depth).toBeGreaterThanOrEqual(CLEARANCE + 2);
			expect(t.y + TRAM.canopy + 1).toBeLessThan(CITY.ceiling - CITY.girderDepth - AIRSPACE);
			expect(t.stations.length).toBeGreaterThanOrEqual(2);
			expect(t.pylons.length).toBeGreaterThan(10);
			// Over a street's crown, its pylons out of the crossings.
			const street = c.streets.find((s) => s.axis === 'x' && Math.abs(s.at - t.z) < 0.01);
			expect(street).toBeDefined();
			expect(street!.median).toBe(0);
			const inCrossing = t.pylons.filter((x) =>
				crossings(c).some(
					(cr) => x > cr.x0 - TRAM.pylon && x < cr.x1 + TRAM.pylon && t.z > cr.z0 && t.z < cr.z1
				)
			);
			expect(inCrossing).toEqual([]);
			// Nothing stands in its way: no building, no walkway, no part of the highway.
			const corridor = { x0: t.x0, x1: t.x1, z0: t.z - 7, z1: t.z + 7 };
			expect(c.buildings.flatMap((b) => b.parts).filter((p) => overlaps(corridor, p))).toEqual([]);
			expect(c.bridges.filter((b) => overlaps(corridor, b))).toEqual([]);
			const hw = c.highway;
			if (hw)
				for (const p of hw.pylons)
					expect(overlaps(corridor, { x0: p.x, x1: p.x, z0: p.z, z1: p.z }, -2)).toBe(false);
		}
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

	it('keeps the arrival’s way down clear: it comes level far above anything the levels build', () => {
		for (const c of cities) {
			for (const route of [arrivalRoute(ceilingBreach(c)), arrivalRoute(wallBreach(c))]) {
				const tops = levelsOf(c).tram ? levelsOf(c).tram!.y + TRAM.canopy + 1 : TERRACE_RISE + 2;
				for (let s = 0; s <= route.total; s += 5)
					expect(pointAt(route, s).y).toBeGreaterThan(tops + 100);
			}
			expect(ARRIVAL.length).toBeGreaterThan(0);
		}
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

const flatBridges = (seed: number) => cityLayout(seed).bridges.length;
const opposite = (s: Ramp['wall']): Ramp['wall'] =>
	s === 'x0' ? 'x1' : s === 'x1' ? 'x0' : s === 'z0' ? 'z1' : 'z0';
const touches = (r: Rect, t: Rect) =>
	r.x0 <= t.x1 + 0.01 && t.x0 <= r.x1 + 0.01 && r.z0 <= t.z1 + 0.01 && t.z0 <= r.z1 + 0.01;
