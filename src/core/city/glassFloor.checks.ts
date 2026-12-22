// Broken glass lands on the real floor under it (#1039): the checks behind
// glassFloor.test.ts (a seeded sample) and glassFloor.sweep.test.ts (every
// seed's city). David: "broken glass does not fall down onto steps properly".
// Every pane near an outdoor flight (stairs, road ramps, the tunnel's mouths,
// the tram stairs) breaks, and so does a pane hung over each flight's middle,
// thrown along it; each flake its shards leave must lie within a few cm of
// the floor under its middle and under each corner.
import { expect } from 'vitest';
import { floorIndex, type FloorIndex } from '../collision/floor';
import { cityWorld, landBoxes } from '../world/city';
import { cityFlights, type CityFlight } from '../world/structure';
import { Debris, GLASS, Glass, flakeCorners, type Break, type Pane } from './glass';
import type { CityLayout } from './layout';
import { macrossCity } from './levels';

/** A city with every kind of flight: the levels' stairs and ramps, and the tunnel's mouths. */
export const glassFloorCity = (seed: number): CityLayout => macrossCity(seed, { tunnel: true });

/** How far (m) a flake may lie off the floor under it: a few cm, by the issue. */
export const ON_FLOOR = 0.03;

/** A pane hung over a flight's middle, its width along the flight: its shards rain on the steps. */
function paneOver({ flight: f }: CityFlight, i: number): Pane {
	const dx = f.to[0] - f.from[0],
		dz = f.to[1] - f.from[1];
	const run = Math.hypot(dx, dz) || 1;
	const along: [number, number] = [dx / run, dz / run];
	return {
		id: `over-flight-${i}`,
		x: (f.from[0] + f.to[0]) / 2,
		y: Math.max(f.y0, f.y1) + 3,
		z: (f.from[1] + f.to[1]) / 2,
		along,
		out: [-along[1], along[0]],
		width: run,
		height: 2,
		shop: true,
		ground: f.y0,
		variant: 0,
		seed: 0.5
	};
}

/**
 * The breaks near one outdoor flight: the real panes a slam at its foot and
 * its head reaches, and one hung over it.
 */
export function breaksNearFlight(glass: Glass, fl: CityFlight, i: number): Break[] {
	const f = fl.flight;
	// A fresh run each flight, so the run's cap on broken panes never leaves one out.
	glass.reset();
	for (const [x, z] of [f.from, f.to])
		glass.hit('slam', { x, y: Math.max(f.y0, f.y1) + 2, z }, 0, 1);
	// Gently: most of its shards come down on the flight itself.
	return [...glass.due(Infinity), { pane: paneOver(fl, i), at: 0, force: 0.25, distance: 0 }];
}

/** Where a flake lies off the floor under (x, z), over or under it: within ON_FLOOR, or how far. */
function offFloor(floor: FloorIndex, x: number, y: number, z: number): number {
	const rest = y - GLASS.lift;
	// The surface at or just over where it lies: none means it floats or is sunk.
	const under = floor.below(x, rest + ON_FLOOR, z);
	return Math.abs(under - rest);
}

export interface GlassFloorResult {
	readonly flakes: number;
	/** Flakes whose middle is over one of the flights' steps, above its foot. */
	readonly onSteps: number;
	readonly offenders: readonly string[];
}

/** Breaks every pane near the outdoor flights of `layout` and checks where each flake lies. */
export function glassOnFloor(layout: CityLayout): GlassFloorResult {
	const floor = floorIndex(landBoxes(cityWorld(layout)));
	const flights = cityFlights(layout);
	const steps = floorIndex(flights.flatMap((f) => f.steps));
	const debris = new Debris({ lowPower: false });
	debris.floor = floor;
	const offenders: string[] = [];
	let flakes = 0,
		onSteps = 0;
	const g = debris.glitter;
	const glass = new Glass(layout, { lowPower: false });
	flights.forEach((fl, n) => {
		// One flight at a time, every shard down, so the ring never overwrites a flake unchecked.
		for (const b of breaksNearFlight(glass, fl, n)) debris.burst(b);
		for (let t = 0; t < GLASS.shardLifeMs.desktop && debris.shards.count > 0; t += 16)
			debris.step(16);
		for (const i of g.take()) {
			flakes++;
			const x = g.x[i]!,
				y = g.y[i]!,
				z = g.z[i]!;
			const where = `flight ${n} flake at ${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
			const mid = offFloor(floor, x, y, z);
			if (!(mid <= ON_FLOOR)) offenders.push(`${where}: middle ${mid.toFixed(3)} m off`);
			flakeCorners(g.seed[i]!, g.size[i]!).forEach(([dx, dz], k) => {
				const off = offFloor(floor, x + dx, g.cy[i * 3 + k]!, z + dz);
				if (!(off <= ON_FLOOR)) offenders.push(`${where}: corner ${k} ${off.toFixed(3)} m off`);
			});
			const step = steps.below(x, y, z);
			if (step > 0.1 && Math.abs(step - (y - GLASS.lift)) <= ON_FLOOR) onSteps++;
		}
	});
	return { flakes, onSteps, offenders };
}

/** The whole check for one city: flakes landed, some on the steps, none off the floor. */
export function expectGlassOnFloor(layout: CityLayout): void {
	const r = glassOnFloor(layout);
	expect(r.flakes).toBeGreaterThan(0);
	expect(r.onSteps).toBeGreaterThan(0);
	expect(r.offenders.slice(0, 20)).toEqual([]);
}
