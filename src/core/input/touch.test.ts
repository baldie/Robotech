import { describe, expect, it } from 'vitest';
import type { Form } from '../guardian/mode';
import {
	defaultTouchTuning as tuning,
	formScheme,
	pickTiltAll,
	screenAttitude,
	tiltHandover,
	tiltStick,
	touchCommands,
	type Finger
} from './touch';

const deg = Math.PI / 180;

describe('screenAttitude', () => {
	it('reads a phone flat on a table as level', () => {
		const flat = screenAttitude({ beta: 0, gamma: 0 }, 0);
		expect(flat.pitch).toBeCloseTo(0);
		expect(flat.bank).toBeCloseTo(0);
	});

	it('reads an upright portrait phone as pitched 90 degrees', () => {
		expect(screenAttitude({ beta: 90, gamma: 0 }, 0).pitch).toBeCloseTo(90 * deg);
	});

	it('banks right when the right edge of the screen goes down, in portrait', () => {
		expect(screenAttitude({ beta: 40, gamma: 20 }, 0).bank).toBeGreaterThan(0.2);
		expect(screenAttitude({ beta: 40, gamma: -20 }, 0).bank).toBeLessThan(-0.2);
	});

	it('swaps the axes in landscape: rolling about the long edge pitches, beta banks', () => {
		// Angle 90: turned counter-clockwise, so the device's top is at screen left.
		// Device x (its short edge) now points up the screen.
		const lifted = screenAttitude({ beta: 0, gamma: -40 }, 90);
		expect(lifted.pitch).toBeCloseTo(40 * deg);
		expect(Math.abs(lifted.bank)).toBeLessThan(1e-9);
		// The device top (screen left) goes up => the screen's right edge goes down.
		expect(screenAttitude({ beta: 20, gamma: -40 }, 90).bank).toBeGreaterThan(0.1);
		// Angle 270 is the mirror image.
		expect(screenAttitude({ beta: 0, gamma: 40 }, 270).pitch).toBeCloseTo(40 * deg);
		expect(screenAttitude({ beta: -20, gamma: 40 }, 270).bank).toBeGreaterThan(0.1);
	});
});

describe('tiltStick', () => {
	const held = { pitch: 35 * deg, bank: 0 };

	it('is centred at the attitude captured at launch, inside the deadzone', () => {
		expect(tiltStick(held, held, tuning)).toEqual({ pitch: 0, yaw: 0 });
		expect(tiltStick({ pitch: held.pitch + 2 * deg, bank: -2 * deg }, held, tuning)).toEqual({
			pitch: 0,
			yaw: 0
		});
	});

	it('pulls back for nose up and banks right for a right turn, clamped at full', () => {
		const back = tiltStick({ pitch: held.pitch + 10 * deg, bank: 0 }, held, tuning);
		expect(back.pitch).toBeGreaterThan(0);
		expect(back.pitch).toBeLessThan(1);
		const right = tiltStick({ pitch: held.pitch, bank: 12 * deg }, held, tuning);
		expect(right.yaw).toBeGreaterThan(0);
		const hard = tiltStick({ pitch: held.pitch - 80 * deg, bank: -70 * deg }, held, tuning);
		expect(hard).toEqual({ pitch: -1, yaw: -1 });
	});

	it('takes the short way round when pitch crosses the +/-180 seam', () => {
		const ref = { pitch: 175 * deg, bank: 0 };
		const over = tiltStick({ pitch: -175 * deg, bank: 0 }, ref, tuning);
		expect(over.pitch).toBeGreaterThan(0);
		expect(over.pitch).toBeLessThan(1);
	});
});

/** Roles in landing order, as flightInput.ts assigns them: steer, then lever. */
const finger = (dx: number, dy: number, role: Finger['role'] = 'steer'): Finger => ({
	dx,
	dy,
	role
});
const lever = (dx: number, dy: number) => finger(dx, dy, 'lever');
const R = 100;

describe('touchCommands, drag scheme', () => {
	const drag = (fingers: Finger[], throttle = 0.5) =>
		touchCommands({ scheme: 'drag', fingers, radius: R, tilt: null, throttle }, tuning);

	it('does nothing with no finger down, and keeps the throttle where it is', () => {
		expect(drag([], 0.8)).toEqual({
			pitch: 0,
			yaw: 0,
			roll: 0,
			throttleRate: 0,
			boost: false,
			ground: { turn: 0, strafe: 0 }
		});
	});

	it('steers by the first finger offset from where it landed: up is nose up, like the mouse', () => {
		expect(drag([finger(0, 0)])).toMatchObject({ pitch: 0, yaw: 0 });
		expect(drag([finger(5, -5)])).toMatchObject({ pitch: 0, yaw: 0 });
		const half = drag([finger(55, -55)]);
		expect(half.yaw).toBeCloseTo(0.5);
		expect(half.pitch).toBeCloseTo(0.5);
		expect(drag([finger(-400, 400)])).toMatchObject({ pitch: -1, yaw: -1 });
	});

	it('uses a second finger as a throttle lever, boosting past the gate', () => {
		const up = drag([finger(0, 0), lever(0, -55)]);
		expect(up.throttleRate).toBeCloseTo(0.5);
		expect(up.boost).toBe(false);
		expect(drag([finger(0, 0), lever(0, 400)])).toMatchObject({ throttleRate: -1, boost: false });
		expect(drag([finger(0, 0), lever(0, -200)])).toMatchObject({ throttleRate: 1, boost: true });
	});

	it('keeps the lever a lever when the steering finger lifts (#82 review)', () => {
		// The lever is held at boost and the steering thumb lifts: no full nose-up.
		const leverOnly = drag([lever(0, -200)]);
		expect(leverOnly).toMatchObject({ pitch: 0, yaw: 0, throttleRate: 1, boost: true });
		// A new finger landing then steers, and the lever keeps the throttle.
		const resumed = drag([lever(0, -200), finger(55, 0)]);
		expect(resumed.yaw).toBeCloseTo(0.5);
		expect(resumed.boost).toBe(true);
	});
});

describe('touchCommands, tilt scheme', () => {
	const tilt = { pitch: 10 * deg, yaw: 0 };
	const fly = (fingers: Finger[], throttle = 0.5, reading: typeof tilt | null = tilt) =>
		touchCommands({ scheme: 'tilt', fingers, radius: R, tilt: reading, throttle }, tuning);

	it('steers by tilt and ignores where fingers slide', () => {
		const out = fly([finger(300, 300)]);
		expect(out.pitch).toBe(tilt.pitch);
		expect(out.yaw).toBe(0);
	});

	it('boosts while one finger is held and brakes with two', () => {
		expect(fly([]).boost).toBe(false);
		expect(fly([finger(0, 0)]).boost).toBe(true);
		expect(fly([finger(0, 0), lever(0, 0)])).toMatchObject({ boost: false, throttleRate: -1 });
	});

	it('eases the throttle back to cruise once the brake is released', () => {
		expect(fly([], 0.5).throttleRate).toBe(0);
		expect(fly([], 0.1).throttleRate).toBeGreaterThan(0);
		expect(fly([], 0.9).throttleRate).toBeLessThan(0);
	});

	it('falls back to drag steering when no orientation reading has arrived', () => {
		const out = fly([finger(55, 0)], 0.5, null);
		expect(out.yaw).toBeCloseTo(0.5);
		expect(out.boost).toBe(false);
	});
});

describe('tilt steers only the fighter (#931)', () => {
	const FORMS: readonly Form[] = ['fighter', 'guardian', 'battloid'];
	const tilted = { pitch: 0.6, yaw: 0.8 };

	it.each(FORMS)('%s: tilt steers only in Fighter; drag is drag in every form', (form) => {
		const fighter = form === 'fighter';
		const scheme = formScheme('tilt', fighter, false);
		expect(scheme).toBe(fighter ? 'tilt' : 'drag');
		expect(formScheme('drag', fighter, false)).toBe('drag');
		// A held tilt, no finger: the fighter turns, Guardian and Battloid do not.
		const out = touchCommands(
			{ scheme, fingers: [], radius: 15, tilt: fighter ? tilted : null, throttle: 0.5 },
			tuning
		);
		expect(out.pitch).toBe(fighter ? tilted.pitch : 0);
		expect(out.yaw).toBe(fighter ? tilted.yaw : 0);
		expect(out.ground.turn).toBe(fighter ? tilted.yaw : 0);
	});

	it.each(FORMS)('%s: ?tiltall=on keeps tilt in every form', (form) => {
		expect(formScheme('tilt', form === 'fighter', true)).toBe('tilt');
	});

	it('hands over: a flip re-anchors the fingers, and tilt coming back re-centres', () => {
		expect(tiltHandover('tilt', 'drag')).toEqual({ reanchor: true, recentre: false });
		expect(tiltHandover('drag', 'tilt')).toEqual({ reanchor: true, recentre: true });
		expect(tiltHandover('tilt', 'tilt')).toEqual({ reanchor: false, recentre: false });
		expect(tiltHandover('drag', 'drag')).toEqual({ reanchor: false, recentre: false });
	});

	it('reads ?tiltall=on as the kill switch, anything else as Fighter only', () => {
		expect(pickTiltAll('?tiltall=on')).toBe(true);
		expect(pickTiltAll('?tiltall=1')).toBe(true);
		expect(pickTiltAll('')).toBe(false);
		expect(pickTiltAll('?tiltall=off')).toBe(false);
	});
});
