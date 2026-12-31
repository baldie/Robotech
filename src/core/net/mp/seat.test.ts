import { TOSSED, type Tossed } from '../../onfoot/tossed';
import { describe, expect, it } from 'vitest';
import { createMode } from '../../guardian/mode';
import { LOOK_ROUND } from '../../onfoot/footPoses';
import { createPilot, type Pilot } from '../../onfoot/pilot';
import { seatPose } from './seat';

/** The machine parked where the pilot got out, nose turned a quarter. */
const parked = {
	position: { x: -884.5, y: 7.9, z: -57.2 },
	orientation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
	speed: 0
};

describe('the pose a page sends for its own seat (#1607)', () => {
	it("is the pilot's on foot, never the parked craft's, and the craft's in the seat", () => {
		const facing = 1.2;
		const pilot = createPilot({ x: -730.7, y: 0, z: 60.2 }, facing);
		const walking = seatPose({ craft: parked, foot: pilot, mode: null }, 40);
		expect(walking.body).toBe('pilot');
		expect([walking.x, walking.y, walking.z]).toEqual([-730.7, 0, 60.2]);
		expect(walking.tick).toBe(40);
		// The body's heading as a turn about up, as the pilot's own view draws it.
		expect(walking.qx).toBe(0);
		expect(walking.qz).toBe(0);
		expect(walking.qy).toBeCloseTo(Math.sin(facing / 2), 12);
		expect(walking.qw).toBeCloseTo(Math.cos(facing / 2), 12);

		const flying = seatPose({ craft: parked, foot: null, mode: null }, 41);
		expect(flying).toEqual({
			tick: 41,
			body: 'craft',
			form: 'fighter',
			progress: 0,
			stand: 0,
			park: 0,
			x: -884.5,
			y: 7.9,
			z: -57.2,
			qx: 0,
			qy: Math.SQRT1_2,
			qz: 0,
			qw: Math.SQRT1_2
		});
	});

	it("carries the craft's form and its transform from core's mode (#1644)", () => {
		const form = (mode: ReturnType<typeof createMode> | null) => {
			const p = seatPose({ craft: parked, foot: null, mode }, 7);
			return [p.form, p.progress, p.stand];
		};
		expect(form(null)).toEqual(['fighter', 0, 0]);
		expect(form(createMode())).toEqual(['fighter', 0, 0]);
		// Transforming into Guardian, partway; Guardian; standing up into Battloid; Battloid.
		expect(form({ ...createMode(), form: 'guardian', progress: 0.4 })).toEqual([
			'guardian',
			0.4,
			0
		]);
		expect(form({ ...createMode(), form: 'guardian', progress: 1 })).toEqual(['guardian', 1, 0]);
		expect(form({ ...createMode(), form: 'battloid', progress: 1, stand: 0.7 })).toEqual([
			'battloid',
			1,
			0.7
		]);
		expect(form({ ...createMode(), form: 'battloid', progress: 1, stand: 1 })).toEqual([
			'battloid',
			1,
			1
		]);
		// Folding back to the Fighter: headed there, the legs still partway down.
		expect(form({ ...createMode(), form: 'fighter', progress: 0.3 })).toEqual(['fighter', 0.3, 0]);
		// On foot, the pose is the pilot's: no form of its own, whatever the parked craft is in.
		const pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		const walking = seatPose(
			{ craft: parked, foot: pilot, mode: { ...createMode(), form: 'guardian', progress: 1 } },
			8
		);
		expect([walking.form, walking.progress, walking.stand]).toEqual(['fighter', 0, 0]);
	});

	it('on foot, carries the parked craft where it was left, in its form (#1737)', () => {
		const pilot = createPilot({ x: -730.7, y: 0, z: 60.2 }, 0.4);
		const mode = { ...createMode(), form: 'battloid' as const, progress: 1, stand: 1 };
		const walking = seatPose({ craft: parked, foot: pilot, mode }, 9);
		expect(walking.parked).toEqual({
			form: 'battloid',
			progress: 1,
			stand: 1,
			park: 0,
			x: -884.5,
			y: 7.9,
			z: -57.2,
			qx: 0,
			qy: Math.SQRT1_2,
			qz: 0,
			qw: Math.SQRT1_2
		});
		// A craft with no modes parks as the Fighter.
		expect(seatPose({ craft: parked, foot: pilot, mode: null }, 10).parked?.form).toBe('fighter');
		// In the seat, the craft is the pose itself: nothing parked.
		expect(seatPose({ craft: parked, foot: null, mode }, 11)).not.toHaveProperty('parked');
	});

	it('on foot, says when the pilot is crouched or in the air, and nothing standing (#2348)', () => {
		const pilot = createPilot({ x: 2, y: 0, z: 3 }, 0);
		const stance = (foot: typeof pilot) => seatPose({ craft: parked, foot, mode: null }, 12).stance;
		// On its feet, moving or not: the motion says the rest, so nothing rides.
		expect(seatPose({ craft: parked, foot: pilot, mode: null }, 12)).not.toHaveProperty('stance');
		expect(stance({ ...pilot, vx: 5.2, gait: 1 })).toBeUndefined();
		// Down more than halfway (core eases the crouch): crouched.
		expect(stance({ ...pilot, crouch: 0.4 })).toBeUndefined();
		expect(stance({ ...pilot, crouch: 0.6 })).toBe('crouch');
		// Off the ground, crouched or not: in the air.
		expect(stance({ ...pilot, grounded: false, vy: 6 })).toBe('air');
		expect(stance({ ...pilot, grounded: false, crouch: 1 })).toBe('air');
		// In the seat: no stance.
		expect(seatPose({ craft: parked, foot: null, mode: null }, 13)).not.toHaveProperty('stance');
	});

	it('says when the pilot slides, low as they are, but not in the air (#4042)', () => {
		const pilot = {
			...createPilot({ x: 2, y: 0, z: 3 }, 0),
			vx: 20,
			crouch: 1,
			slide: true as const
		};
		const stance = (foot: typeof pilot) => seatPose({ craft: parked, foot, mode: null }, 12).stance;
		expect(stance(pilot)).toBe('slide');
		expect(stance({ ...pilot, grounded: false })).toBe('air');
	});

	it('says which side a thrown pilot lies on, and nothing of it once they get up (#4073)', () => {
		const pilot = { ...createPilot({ x: 2, y: 0, z: 3 }, 0), crouch: 1 };
		const stance = (tossed: Tossed, more = {}) =>
			seatPose({ craft: parked, foot: { ...pilot, tossed, ...more }, mode: null }, 12).stance;
		expect(stance({ how: 'down', ms: 100, side: 'back' })).toBe('back');
		expect(stance({ how: 'down', ms: 100, side: 'front' })).toBe('front');
		expect(stance({ how: 'down', ms: TOSSED.lieMs + 1, side: 'front' })).toBe('crouch');
		expect(stance({ how: 'held', ms: 100 }, { grounded: false })).toBe('air');
	});

	it('says a thrown rider is in the air tucked, and then rolling, and nothing once they are up (#4093)', () => {
		const pilot = { ...createPilot({ x: 2, y: 0, z: 3 }, 0), crouch: 0.2 };
		const stance = (more: Partial<Pilot>) =>
			seatPose({ craft: parked, foot: { ...pilot, ...more }, mode: null }, 12).stance;
		expect(stance({ tumble: {}, grounded: false })).toBe('thrown');
		expect(stance({ tumble: { down: 100, back: true } })).toBe('roll');
		expect(stance({})).toBeUndefined();
	});

	it('says when the pilot brakes, and where the head looks off the body (#4080)', () => {
		const pilot = { ...createPilot({ x: 2, y: 0, z: 3 }, 0.5), brake: 100, yaw: 1.234 };
		const pose = (foot: Pilot) => seatPose({ craft: parked, foot, mode: null }, 12);
		expect(pose(pilot).stance).toBe('brake');
		expect(pose(pilot).look).toBeCloseTo(0.73, 9);
		// Round the back, no further than the neck goes; near enough straight ahead, no byte.
		expect(pose({ ...pilot, yaw: 0.5 - 3 }).look).toBeCloseTo(-LOOK_ROUND.reach, 9);
		expect(pose({ ...pilot, yaw: 0.52 })).not.toHaveProperty('look');
	});
});
