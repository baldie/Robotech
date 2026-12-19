import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	type ModeState
} from '../guardian/mode';
import { canBoard, canExit, exitPilot, machineBox, soleOf } from './exit';
import { createPilot, PILOT } from './pilot';
import { TAKEOFF } from '../spare/takeoff';
import { WHEELED_BODY } from './shape';

const T = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };
const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const open = { near: () => [street] };
const fighter: ModeState = createMode();
const guardian: ModeState = { ...createMode(), form: 'guardian', progress: 1, grounded: true };
const battloid: ModeState = { ...guardian, form: 'battloid', stand: 1 };
const parked = (mode: ModeState, speed = 0): FlightState => ({
	position: {
		x: 10,
		y:
			mode.form === 'fighter' && mode.progress === 0
				? TAKEOFF.rideHeight
				: mode.stand
					? T.battloid.footHeight
					: T.footHeight,
		z: 20
	},
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed
});

describe('getting out and back in (#222)', () => {
	it('lets the pilot out of Guardian or Battloid standing still on its feet, or a wheeled Fighter stopped (#2107)', () => {
		expect(canExit(guardian, parked(guardian))).toBe(true);
		expect(canExit(battloid, parked(battloid))).toBe(true);
		expect(canExit(fighter, parked(fighter), true)).toBe(true);
	});

	it('never in flight, mid-transform, in the air or on the move', () => {
		expect(canExit(createMode(), parked(guardian))).toBe(false);
		expect(canExit(fighter, parked(fighter), false)).toBe(false);
		expect(canExit(fighter, parked(fighter, 4), true)).toBe(false);
		expect(canExit({ ...fighter, progress: 0.3 }, parked(fighter), true)).toBe(false);
		expect(canExit(null, parked(guardian))).toBe(false);
		expect(canExit({ ...guardian, progress: 0.6 }, parked(guardian))).toBe(false);
		expect(canExit({ ...battloid, stand: 0.5 }, parked(battloid))).toBe(false);
		expect(canExit({ ...guardian, grounded: false }, parked(guardian))).toBe(false);
		expect(canExit(guardian, parked(guardian, 6))).toBe(false);
		// Nor while it strafes (#657).
		expect(canExit({ ...guardian, side: 6 }, parked(guardian))).toBe(false);
		// Headed back to the fighter: it is taking off.
		expect(canExit({ ...guardian, form: 'fighter' }, parked(guardian))).toBe(false);
	});

	it('sets the pilot down on the street at its left, facing the way it faces', () => {
		const craft = parked(guardian);
		const pilot = exitPilot(craft, guardian, T, PILOT, open)!;
		expect(pilot).not.toBeNull();
		expect(pilot.position.y).toBeCloseTo(0, 6);
		// Heading 0 faces +z: its left is -x.
		expect(pilot.position.x).toBeLessThan(craft.position.x - 2.4);
		expect(pilot.yaw).toBeCloseTo(0, 6);
		// Clear of the machine, and beside it.
		expect(canBoard(pilot, craft, guardian, T)).toBe(true);
	});

	it('tries the other side when a wall stands at its left, and stays in when boxed in', () => {
		const craft = parked(guardian);
		const wall = box({ x: 5, y: 3, z: 20 }, { x: 1, y: 3, z: 20 });
		const pilot = exitPilot(craft, guardian, T, PILOT, { near: () => [street, wall] })!;
		expect(pilot.position.x).toBeGreaterThan(craft.position.x);
		const crate = box({ x: 10, y: 3, z: 20 }, { x: 9, y: 3, z: 12 });
		expect(exitPilot(craft, guardian, T, PILOT, { near: () => [street, crate] })).toBeNull();
	});

	it('climbs back in only from beside the machine', () => {
		const craft = parked(battloid);
		const body = machineBox(craft, battloid, T);
		expect(body.center.y - body.half.y).toBeCloseTo(0, 6);
		expect(body.center.y + body.half.y).toBeGreaterThan(12);
		const beside = createPilot({ x: 10 + body.half.x + 1, y: 0, z: 20 }, 0);
		expect(canBoard(beside, craft, battloid, T)).toBe(true);
		const far = createPilot({ x: 10 + body.half.x + 6, y: 0, z: 20 }, 0);
		expect(canBoard(far, craft, battloid, T)).toBe(false);
		const above = createPilot({ x: 10 + body.half.x + 1, y: 8, z: 20 }, 0);
		expect(canBoard(above, craft, battloid, T)).toBe(false);
	});

	it('wheeled Fighter (#2107): soles at rideHeight below pivot, sets pilot down within boarding reach, and falls back round the fuselage', () => {
		const craft = parked(fighter);
		expect(soleOf(craft, fighter, T)).toBeCloseTo(0, 6);
		const pilot = exitPilot(craft, fighter, T, PILOT, open)!;
		expect(pilot).not.toBeNull();
		expect(pilot.position.y).toBeCloseTo(0, 6);
		expect(pilot.position.x).toBeLessThan(craft.position.x - WHEELED_BODY.halfWidth);
		expect(canBoard(pilot, craft, fighter, T)).toBe(true);

		// Both sides walled in: sets the pilot clear behind the tail, still within boarding reach.
		const leftWall = box({ x: 10 - 3.8, y: 2, z: 20 }, { x: 1.5, y: 2, z: 12 });
		const rightWall = box({ x: 10 + 3.8, y: 2, z: 20 }, { x: 1.5, y: 2, z: 12 });
		const aft = exitPilot(craft, fighter, T, PILOT, {
			near: () => [street, leftWall, rightWall]
		})!;
		expect(aft).not.toBeNull();
		expect(aft.position.z).toBeLessThan(craft.position.z - WHEELED_BODY.halfLength);
		expect(canBoard(aft, craft, fighter, T)).toBe(true);
	});
});
