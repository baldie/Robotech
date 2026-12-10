import { describe, expect, it } from 'vitest';
import { defaultTouchTuning, touchCommands, type Finger } from './touch';
import { addGround, groundInput, keyGround, padGround, pickStrafe, touchGround } from './strafe';

const keys = (over: Partial<Parameters<typeof keyGround>[0]> = {}) =>
	keyGround({ left: false, right: false, turnLeft: false, turnRight: false, ...over });

describe('strafing on the ground (#657)', () => {
	it('is on unless ?strafe=off says otherwise', () => {
		expect(pickStrafe('')).toBe(true);
		expect(pickStrafe('?strafe=on')).toBe(true);
		expect(pickStrafe('?strafe=off')).toBe(false);
		expect(pickStrafe('?strafe=0')).toBe(false);
	});

	it('reads A and D as a sideways move and leaves the turn alone', () => {
		expect(keys({ right: true })).toEqual({ turn: 0, strafe: 1 });
		expect(keys({ left: true })).toEqual({ turn: 0, strafe: -1 });
		expect(keys({ left: true, right: true })).toEqual({ turn: 0, strafe: 0 });
	});

	it('still turns on the arrows', () => {
		expect(keys({ turnRight: true })).toEqual({ turn: 1, strafe: 0 });
		expect(keys({ turnLeft: true, right: true })).toEqual({ turn: -1, strafe: 1 });
	});

	it("strafes on the pad's left stick and turns on its right stick and shoulders", () => {
		expect(padGround({ leftX: 0.7, rightX: 0, shoulders: 0 })).toEqual({ turn: 0, strafe: 0.7 });
		expect(padGround({ leftX: 0, rightX: -0.5, shoulders: 0 })).toEqual({
			turn: -0.5,
			strafe: 0
		});
		expect(padGround({ leftX: 0, rightX: 0.8, shoulders: 1 }).turn).toBe(1);
	});

	it('strafes on the first finger and turns on the second (drag); tilt only turns', () => {
		expect(touchGround({ tilt: false, steerX: 0.6, leverX: -0.4 })).toEqual({
			turn: -0.4,
			strafe: 0.6
		});
		expect(touchGround({ tilt: true, steerX: 0.6, leverX: 0 })).toEqual({ turn: 0.6, strafe: 0 });
	});

	it('reads the same fingers through touchCommands', () => {
		const finger = (dx: number, role: Finger['role']): Finger => ({ dx, dy: 0, role });
		const drag = touchCommands(
			{
				scheme: 'drag',
				fingers: [finger(100, 'steer'), finger(-100, 'lever')],
				radius: 100,
				tilt: null,
				throttle: 0.5
			},
			defaultTouchTuning
		);
		// The fighter's reading is as it was: the first finger yaws.
		expect(drag.yaw).toBe(1);
		expect(drag.ground).toEqual({ turn: -1, strafe: 1 });
		const tilt = touchCommands(
			{
				scheme: 'tilt',
				fingers: [],
				radius: 100,
				tilt: { pitch: 0, yaw: 0.5 },
				throttle: 0.5
			},
			defaultTouchTuning
		);
		expect(tilt.ground).toEqual({ turn: 0.5, strafe: 0 });
	});

	it('adds two readings, each axis held to -1..1', () => {
		expect(addGround({ turn: 1, strafe: 0.5 }, { turn: 0.5, strafe: -1 })).toEqual({
			turn: 1,
			strafe: -0.5
		});
	});

	it('steers the machine by the ground reading when there is one', () => {
		// D held: the roll is the fighter's, the strafe is the walker's; nothing turns.
		expect(groundInput({ yaw: 0, roll: 1, ground: { turn: 0, strafe: 1 } })).toEqual({
			turn: 0,
			strafe: 1
		});
	});

	it('with ?strafe=off (no ground reading) turns on the yaw and the roll, as before', () => {
		expect(groundInput({ yaw: 0, roll: 1 })).toEqual({ turn: 1, strafe: 0 });
		expect(groundInput({ yaw: 0.6, roll: 0.6 })).toEqual({ turn: 1, strafe: 0 });
	});
});
