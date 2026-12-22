/**
 * The tram stations' stairs (#932), checked for one city: every station has
 * one, it stays between the two tracks (#1016) under the island's own strip
 * and clear of the pylons, the beams, the trains' paths, the buildings and
 * the parked cars, and
 * the pilot on foot walks up it from the street to the platform on the fixed
 * tick. Shared by tramStair.test.ts (a sample) and its sweep (every seed).
 */
import { expect } from 'vitest';
import type { Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { createPilot, PILOT, stepPilot, STAND_STILL, type Pilot } from '../onfoot/pilot';
import { turnBetween } from '../onfoot/pilot';
import { cityProxies } from './biome';
import { parkedCars } from './dressing';
import { footGround } from './ground';
import { itemSize } from './kits';
import type { CityLayout } from './layout';
import {
	levelsOf,
	PLATFORM_EDGE,
	platformTop,
	PYLON_HEAD,
	stairOf,
	TRACKS,
	trackZ,
	TRAM,
	tramPylons,
	type Station,
	type Tram
} from './levels';

const near = (boxes: readonly Box[], x0: number, x1: number, z0: number, z1: number) =>
	boxes.filter(
		(b) =>
			b.center.x + b.half.x + 2 > x0 &&
			b.center.x - b.half.x - 2 < x1 &&
			b.center.z + b.half.z + 2 > z0 &&
			b.center.z - b.half.z - 2 < z1
	);

/** Walks the pilot through `points` (x, z) in turn, facing each, at a jog. Returns the pilot at the end. */
export function walkThrough(
	start: Pilot,
	points: readonly (readonly [number, number])[],
	boxes: readonly Box[],
	seconds = 40
): { pilot: Pilot; reached: number; highest: number } {
	let pilot = start;
	let reached = 0;
	let highest = pilot.position.y;
	for (let i = 0; i < (seconds * 1000) / STEP_MS && reached < points.length; i++) {
		const [tx, tz] = points[reached]!;
		const dx = tx - pilot.position.x,
			dz = tz - pilot.position.z;
		if (Math.hypot(dx, dz) < 0.4) {
			reached++;
			continue;
		}
		const turn = turnBetween(pilot.yaw, Math.atan2(dx, dz));
		pilot = stepPilot(
			pilot,
			{ ...STAND_STILL, turn, forward: Math.min(1, Math.hypot(dx, dz)) },
			STEP_MS,
			PILOT,
			boxes
		).pilot;
		highest = Math.max(highest, pilot.position.y);
	}
	return { pilot, reached, highest };
}

/** The climb from a station's stair foot to the middle of its platform, as waypoints. */
export function climbRoute(tram: Tram, s: Station): [number, number][] {
	const parts = stairOf(tram, s);
	const [midL, topL] = parts.landings as [(typeof parts.landings)[0], (typeof parts.landings)[0]];
	const n = parts.steps.length / 2;
	const zFirst = (parts.steps[0]!.z0 + parts.steps[0]!.z1) / 2;
	const zSecond = (parts.steps[n]!.z0 + parts.steps[n]!.z1) / 2;
	const midX = (midL.x0 + midL.x1) / 2;
	const topX = (topL.x0 + topL.x1) / 2;
	const platformZ = tram.z;
	return [
		[midX, zFirst],
		[midX, zSecond],
		[topX, zSecond],
		[(s.x0 + s.x1) / 2, platformZ]
	];
}

export function tramStairChecks(city: CityLayout): void {
	const tram = levelsOf(city).tram;
	if (!tram) return;
	const proxies = [...cityProxies(city, [], { holdDress: false }), ...footGround(city)];
	const cars = parkedCars(city);
	const reach = PLATFORM_EDGE;
	for (const [i, s] of tram.stations.entries()) {
		const parts = stairOf(tram, s);
		const r = parts.rect;
		const what = `seed ${city.seed} station ${i}`;
		// In the island's own strip of the street, between the tracks: the lanes either side stay clear.
		expect(r.z0, what).toBeGreaterThanOrEqual(tram.z - reach - 1e-6);
		expect(r.z1, what).toBeLessThanOrEqual(tram.z + reach + 1e-6);
		expect(r.x0, what).toBeGreaterThanOrEqual(tram.x0);
		expect(r.x1, what).toBeLessThanOrEqual(tram.x1);
		// Off the station's end, and clear of the trains: nothing under a beam's width or a car's.
		expect(r.x1 <= s.x0 + 1e-6 || r.x0 >= s.x1 - 1e-6, what).toBe(true);
		const slabs = [...parts.steps, ...parts.landings, ...parts.posts];
		for (const p of slabs)
			for (const k of TRACKS) {
				const c = trackZ(tram, k);
				const off = Math.max(TRAM.car.width, TRAM.beam) / 2;
				expect(p.z1 <= c - off || p.z0 >= c + off, `${what}: a slab under track ${k}`).toBe(true);
			}
		// Clear of the pylons, their heads and the beams, by the pilot's width.
		for (const { x } of tramPylons(tram)) {
			const pylon = {
				x0: x - TRAM.pylon,
				x1: x + TRAM.pylon,
				z0: tram.z - TRAM.pylon,
				z1: tram.z + TRAM.pylon
			};
			const head = { x0: x - 1, x1: x + 1, z0: tram.z - PYLON_HEAD, z1: tram.z + PYLON_HEAD };
			const headY0 = tram.y - TRAM.depth - 1.4;
			for (const p of slabs) {
				const gap = PILOT.radius;
				const hits = (q: typeof pylon) =>
					p.x0 < q.x1 + gap && p.x1 > q.x0 - gap && p.z0 < q.z1 + gap && p.z1 > q.z0 - gap;
				expect(hits(pylon), `${what}: a stair slab in pylon ${x}`).toBe(false);
				// Over a head's plan, a step stays below it with headroom, or above it.
				if (hits(head))
					expect(
						p.y + PILOT.height <= headY0 || p.y - 0.4 >= tram.y - TRAM.depth + 0.01,
						`${what}: a step under pylon ${x}'s head`
					).toBe(true);
			}
		}
		// No flight or ramp of the levels on it (#992: seed 5's terrace stair stood on one's foot).
		for (const g of levelsOf(city).ramps)
			expect(g.x0 < r.x1 && g.x1 > r.x0 && g.z0 < r.z1 && g.z1 > r.z0, `${what}: a ${g.kind}`).toBe(
				false
			);
		// No building and no parked car in it.
		for (const b of city.buildings)
			for (const p of b.parts)
				expect(p.x0 < r.x1 && p.x1 > r.x0 && p.z0 < r.z1 && p.z1 > r.z0, `${what}: building`).toBe(
					false
				);
		for (const c of cars) {
			if (c.y > 1) continue;
			const [w, , d] = itemSize(c.item);
			const half = Math.max(w, d) / 2;
			expect(
				c.x + half > r.x0 && c.x - half < r.x1 && c.z + half > r.z0 && c.z - half < r.z1,
				`${what}: a car at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`
			).toBe(false);
		}
		// The pilot walks up it from the street to the platform.
		const boxes = near(
			proxies,
			Math.min(r.x0, s.x0) - 10,
			Math.max(r.x1, s.x1) + 10,
			r.z0 - 20,
			r.z1 + 20
		);
		const { foot } = parts;
		const start = createPilot(
			{ x: foot.x - foot.up * 1.5, y: 0, z: foot.z },
			foot.up > 0 ? Math.PI / 2 : -Math.PI / 2
		);
		const climb = walkThrough(start, climbRoute(tram, s), boxes);
		expect(climb.reached, `${what}: waypoints reached`).toBe(4);
		expect(climb.pilot.position.y, what).toBeCloseTo(platformTop(tram), 2);
		expect(climb.pilot.grounded, what).toBe(true);
		// And back down to the street, the same way.
		const down = walkThrough(
			climb.pilot,
			[...climbRoute(tram, s)]
				.reverse()
				.slice(1)
				.concat([[foot.x - foot.up * 1.5, foot.z]]),
			boxes
		);
		expect(down.reached, `${what}: down`).toBe(4);
		expect(down.pilot.position.y, what).toBeCloseTo(0, 2);
	}
}
