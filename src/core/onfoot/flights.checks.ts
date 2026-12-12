// Every flight climbs smoothly (#992): the checks behind flights.test.ts (a
// seeded sample) and flights.sweep.test.ts (every seed's city, every flight).
// David: "when the player on foot is going up and down stairs, they still
// shift their y coordinates on each step resulting in a jagged animation".
// A flight is one kind of thing (core/world/flight), indoors and out; these
// walk each one up and down as a player holding the stick does, and measure
// the feet and the camera frame by frame.
import { expect } from 'vitest';
import { cityProxies } from '../city/biome';
import type { CityLayout } from '../city/layout';
import { macrossCity } from '../city/levels';
import { STEP_MS } from '../loop';
import { treadOf, type Flight } from '../world/flight';
import { cityFlights } from '../world/structure';
import { footCamera, type FootView } from './camera';
import { createPilot, PILOT, stepPilot, turnBetween, type Pilot } from './pilot';
import { createFootWorld, type FootWorld } from './world';

/** A city with every kind of flight: the levels' stairs and ramps, and the tunnel's mouths. */
export const flightCity = (seed: number): CityLayout => macrossCity(seed, { tunnel: true });

export interface Walkable {
	readonly where: string;
	readonly flight: Flight;
}

/** The flights out of doors in `layout`. */
export const outdoorFlights = (layout: CityLayout): Walkable[] =>
	cityFlights(layout).map((f, i) => ({ where: `outdoor flight ${i}`, flight: f.flight }));

/** The flights inside the buildings `ids`: each one's stair and its open wells. */
export function indoorFlights(world: FootWorld, ids: readonly number[]): Walkable[] {
	const out: Walkable[] = [];
	for (const id of ids) {
		const inside = world.interior(id);
		inside.stair.flights.forEach((f, k) =>
			out.push({ where: `building ${id}, stair flight ${k}`, flight: f })
		);
		inside.wells.forEach((w, j) =>
			w.flights.forEach((f, k) =>
				out.push({ where: `building ${id}, well ${j} flight ${k}`, flight: f })
			)
		);
	}
	return out;
}

export const footWorldOf = (layout: CityLayout): FootWorld =>
	createFootWorld(layout, cityProxies(layout));

/** Walks to `to` with the stick held, recording the feet and the camera's floor every frame. */
function walk(world: FootWorld, pilot: Pilot, to: { x: number; z: number }, sprint: boolean) {
	const feet: number[] = [pilot.position.y];
	const eye: number[] = [];
	let view: FootView | null = null;
	const far = Math.hypot(to.x - pilot.position.x, to.z - pilot.position.z);
	const frames = Math.ceil((far / PILOT.jog / (STEP_MS / 1000)) * 2) + 120;
	for (let i = 0; i < frames; i++) {
		const p = pilot.position;
		if (Math.hypot(to.x - p.x, to.z - p.z) < 0.3) break;
		const boxes = world.near(p.x, p.z, 2.5, p.y - 3, p.y + PILOT.height + 3);
		const turn = turnBetween(pilot.yaw, Math.atan2(to.x - p.x, to.z - p.z));
		pilot = stepPilot(
			pilot,
			{ forward: 1, right: 0, turn, tilt: 0, sprint },
			STEP_MS,
			PILOT,
			boxes
		).pilot;
		view = footCamera(pilot, view, STEP_MS, PILOT, boxes);
		feet.push(pilot.position.y);
		eye.push(view.floor);
	}
	return { pilot, feet, eye };
}

const jumps = (ys: readonly number[]) => ys.slice(1).map((y, i) => Math.abs(y - ys[i]!));

/**
 * Walks `w` up from before its foot to past its head and back down, and
 * expects: both ends reached; the feet never change height in a frame by
 * more than a ramp of the flight's own pitch climbs at that pace, and a slice
 * (0.04 m) more, never a riser at a jolt; nor the camera's floor.
 */
export function expectSmoothClimb(world: FootWorld, w: Walkable, sprint = false): void {
	const f = w.flight;
	const run = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
	const u = [(f.to[0] - f.from[0]) / run, (f.to[1] - f.from[1]) / run] as const;
	const lead = treadOf(f) / 2;
	// Off the foot onto the floor before it, and onto the floor (or the top step) past the head.
	const back = lead + 0.5;
	const on = 0.6;
	const foot = { x: f.from[0] - u[0] * back, z: f.from[1] - u[1] * back };
	const head = { x: f.to[0] + u[0] * on, z: f.to[1] + u[1] * on };
	const start = createPilot({ ...foot, y: f.y0 }, Math.atan2(u[0], u[1]));
	const up = walk(world, start, head, sprint);
	expect(up.pilot.position.y, `${w.where}: up to its head`).toBeCloseTo(f.y1, 3);
	const down = walk(world, up.pilot, foot, sprint);
	expect(down.pilot.position.y, `${w.where}: back down to its foot`).toBeCloseTo(f.y0, 3);
	const pace = (sprint ? PILOT.sprint : PILOT.jog) * (STEP_MS / 1000);
	const ramp = (pace * Math.abs(f.y1 - f.y0)) / (run + lead);
	for (const [way, r] of [
		['up', up],
		['down', down]
	] as const) {
		expect(Math.max(...jumps(r.feet)), `${w.where}: the feet, ${way}`).toBeLessThan(ramp + 0.045);
		expect(Math.max(...jumps(r.eye)), `${w.where}: the camera, ${way}`).toBeLessThan(ramp + 0.045);
	}
}
