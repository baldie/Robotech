// What levels.test.ts and levels.sweep.test.ts share (#2713).
import { expect, it } from 'vitest';
import { ARRIVAL, arrivalRoute } from '../arrival/arrival';
import { ceilingBreach } from '../arrival/ceiling';
import { wallBreach } from '../arrival/wall';
import { pointAt } from '../mission/path';
import type { CityLayout, Rect } from './layout';
import { AIRSPACE, CITY, cityLayout } from './layout';
import type { Ramp } from './levels';
import {
	CLEARANCE,
	groundAt,
	levelsOf,
	macrossCity,
	TERRACE_RISE,
	TRAM,
	type Terrace
} from './levels';

/** Macross City built up over itself (#297), standard since David's call of 2026-12-09. */
export const city = macrossCity(7);
export const flat = cityLayout(7);

export const overlaps = (a: Rect, b: Rect, slack = 0) =>
	a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.z0 < b.z1 - slack && b.z0 < a.z1 - slack;
export const crossings = (layout: CityLayout): Rect[] => {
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

export const flatBridges = (seed: number) => cityLayout(seed).bridges.length;
export const opposite = (s: Ramp['wall']): Ramp['wall'] =>
	s === 'x0' ? 'x1' : s === 'x1' ? 'x0' : s === 'z0' ? 'z1' : 'z0';
export const touches = (r: Rect, t: Rect) =>
	r.x0 <= t.x1 + 0.01 && t.x0 <= r.x1 + 0.01 && r.z0 <= t.z1 + 0.01 && t.z0 <= r.z1 + 0.01;

/** What the levels keep to in each of `cities`. */
export function levelsChecks(cities: readonly CityLayout[]) {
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

	it('runs a tram along a good part of the city, high enough to fly and walk under', () => {
		const withTram = cities.filter((c) => levelsOf(c).tram);
		expect(withTram.length).toBeGreaterThanOrEqual(cities.length - 1);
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
}
