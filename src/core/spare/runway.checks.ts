/**
 * The spare's takeoff path, checked (#792): shared by takeoff.test.ts (a
 * seeded sample) and runway.sweep.test.ts (every seed). Engine-free.
 */
import { expect } from 'vitest';
import { cityProxies } from '../city/biome';
import { cityLayout } from '../city/layout';
import { seeded } from '../breach/random';
import { bayCandidates } from './bays';
import { bayWithRunway } from './spare';
import {
	blockedOver,
	headingOn,
	levelAt,
	parkedWheels,
	runway,
	stepRoll,
	TAKEOFF,
	type Wheels
} from './takeoff';
import type { FlightState } from '../flight/model';

/** Every point of a path along `psi` from `at` for `length` m, its wings' span across, is clear. */
export function pathClear(
	at: { x: number; z: number },
	psi: number,
	length: number,
	blocked: (x: number, z: number) => boolean
): boolean {
	const fx = Math.sin(psi),
		fz = Math.cos(psi);
	for (let d = 2; d <= length; d += 2)
		for (const k of [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]) {
			const s = k * TAKEOFF.halfSpan;
			if (blocked(at.x + fx * d + fz * s, at.z + fz * d - fx * s)) return false;
		}
	return true;
}

/**
 * Builds the city of `seed`, places the spare for several lost machines, and
 * checks each pad: the chosen heading is clear for the roll plus the margin,
 * and a real roll (no boost, then boost) down it reaches the air.
 * Returns how many pads it checked.
 */
export function checkSpareRunways(seed: number, wrecks = 6): number {
	const layout = cityLayout(seed);
	const boxes = cityProxies(layout, [], { cars: false });
	const bays = bayCandidates(layout);
	const blocked = blockedOver(boxes, 0);
	const rnd = seeded(seed);
	let checked = 0;
	for (let i = 0; i < wrecks; i++) {
		const wreck = bays[Math.floor(rnd() * bays.length)]!;
		const at = bayWithRunway(bays, wreck, null, rnd, boxes);
		if (!at) continue;
		const { heading, run } = runway(at, blocked);
		expect(run, `seed ${seed} pad ${at.x},${at.z}`).toBeGreaterThanOrEqual(TAKEOFF.clearRun);
		expect(pathClear(at, heading, TAKEOFF.clearRun, blocked)).toBe(true);
		for (const boost of [false, true]) {
			let craft: FlightState = {
				position: { x: at.x, y: TAKEOFF.rideHeight, z: at.z },
				orientation: levelAt(heading),
				speed: 0
			};
			let wheels: Wheels = { ...parkedWheels(), throttle: 0.5 };
			let airborne = false;
			for (let step = 0; step < 60 * 8 && !airborne; step++) {
				const out = stepRoll(
					craft,
					wheels,
					{ pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost },
					1000 / 60,
					blocked
				);
				craft = out.craft;
				wheels = out.wheels;
				airborne = out.airborne;
			}
			expect(airborne, `seed ${seed} boost ${boost}: stopped short`).toBe(true);
			expect(headingOn(craft.orientation)).toBeCloseTo(heading, 6);
			const rolled = Math.hypot(craft.position.x - at.x, craft.position.z - at.z);
			expect(rolled).toBeLessThan(TAKEOFF.clearRun);
		}
		checked++;
	}
	return checked;
}
