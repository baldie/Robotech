import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	type ModeState
} from '../guardian/mode';
import { machineBox } from './exit';
import { createPilot, PILOT, pushClear, stepPilot, type FootIntent } from './pilot';
import { machineSolids } from './shape';

const T = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };
const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const guardian: ModeState = {
	...createMode(),
	form: 'guardian',
	progress: 1,
	grounded: true,
	park: 1,
	canopy: 1
};
const battloid: ModeState = { ...guardian, form: 'battloid', stand: 1, park: 0 };

/** Parked at (10, 0, 20) on its soles, facing `heading` (radians from +z toward +x). */
function parked(mode: ModeState, heading = 0): FlightState {
	const foot = mode.stand ? T.battloid.footHeight : T.parkFootHeight;
	return {
		position: { x: 10, y: foot, z: 20 },
		orientation: { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) },
		speed: 0
	};
}

/** The machine's own frame (x its right, z its nose) to the world, on the street. */
function at(craft: FlightState, heading: number, x: number, z: number) {
	const c = Math.cos(heading),
		s = Math.sin(heading);
	return { x: craft.position.x + c * x + s * z, z: craft.position.z - s * x + c * z };
}

/** Whether a standing pilot fits with their soles at `y`: nothing pushes them aside. */
function fits(solids: readonly Box[], p: { x: number; z: number }, y = 0): boolean {
	const q = { ...p };
	pushClear(solids, q, y + PILOT.stepUp, y + PILOT.headroom, PILOT.radius);
	return Math.hypot(q.x - p.x, q.z - p.z) < 1e-6;
}

describe("the parked machine's shape (#523)", () => {
	for (const heading of [0, 1.1, -2.5]) {
		describe(`Guardian, heading ${heading}`, () => {
			const craft = parked(guardian, heading);
			const solids = machineSolids(craft, guardian, T);

			it('lets the pilot stand under the nose, the forward fuselage and between the legs', () => {
				for (const [x, z] of [
					[0, 6],
					[0, 3],
					[0.6, 2],
					[0, -0.5],
					[0, -3],
					[-4.5, -4]
				] as const)
					expect(fits(solids, at(craft, heading, x, z)), `at ${x}, ${z}`).toBe(true);
			});

			it('stops the pilot inside a leg, and inside the fuselage at its height', () => {
				expect(fits(solids, at(craft, heading, -2.2, -0.5))).toBe(false);
				expect(fits(solids, at(craft, heading, 2.2, -0.5))).toBe(false);
				// Up at the fuselage (as if on a ledge beside it): solid.
				expect(fits(solids, at(craft, heading, 0, 1), 7)).toBe(false);
				expect(fits(solids, at(craft, heading, 0, 5.5), 7)).toBe(false);
			});
		});
	}

	it('lets a pilot walk in from ahead and stop under the nose', () => {
		const craft = parked(guardian);
		const solids = [street, ...machineSolids(craft, guardian, T)];
		// Ten metres ahead of the nose, facing back along it (-z).
		let pilot = createPilot({ x: 10, y: 0, z: 20 + 14 }, Math.PI);
		const walk: FootIntent = { forward: 1, right: 0, turn: 0, tilt: 0, sprint: false };
		for (let i = 0; i < 400 && pilot.position.z > 20 + 2; i++)
			pilot = stepPilot(pilot, walk, 1000 / 60, PILOT, solids).pilot;
		expect(pilot.position.z).toBeLessThanOrEqual(20 + 2);
		expect(pilot.position.x).toBeCloseTo(10, 3);
		expect(pilot.position.y).toBeCloseTo(0, 3);
	});

	it('Battloid: clear between its legs, solid in them and in its torso', () => {
		const craft = parked(battloid);
		const solids = machineSolids(craft, battloid, T);
		expect(fits(solids, at(craft, 0, 0, 0.3))).toBe(true);
		expect(fits(solids, at(craft, 0, 0, 4))).toBe(true);
		expect(fits(solids, at(craft, 0, -2.6, 0.3))).toBe(false);
		expect(fits(solids, at(craft, 0, 2.6, 0.3))).toBe(false);
		expect(fits(solids, at(craft, 0, 0, 0.3), 10)).toBe(false);
	});

	it('rests on the soles, whatever the legs are doing', () => {
		for (const mode of [guardian, { ...guardian, park: 0 }, battloid]) {
			const craft = parked(mode);
			const foot = mode.stand
				? T.battloid.footHeight
				: T.footHeight + (T.parkFootHeight - T.footHeight) * mode.park;
			craft.position.y = foot;
			const lows = machineSolids(craft, mode, T).map((b) => b.center.y - b.half.y);
			expect(Math.min(...lows)).toBeCloseTo(0, 6);
		}
	});

	it('is the one coarse box while it is anything but a settled Guardian or Battloid', () => {
		const craft = parked(guardian);
		const mid = { ...guardian, progress: 0.5 };
		expect(machineSolids(craft, mid, T)).toEqual([machineBox(craft, mid, T)]);
		const fighter = { ...guardian, form: 'fighter' as const };
		expect(machineSolids(craft, fighter, T)).toEqual([machineBox(craft, fighter, T)]);
	});
});
