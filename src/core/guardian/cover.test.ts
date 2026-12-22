/**
 * Battloid crouches (#689, #1108): C held, as on foot, puts it on one knee
 * anywhere; letting go or moving stands it up, firing brings it up to shoot
 * and it ducks back after. The occlusion itself is cover.fire.test.ts.
 */
import { describe, expect, it } from 'vitest';
import type { Graze } from '../collision/graze';
import { defaultGrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { controlRows, KEYS, keyOf, PAD, padOf } from '../input/bindings';
import type { InputIntent } from '../input/intent';
import { keyGround } from '../input/strafe';
import { STEP_MS } from '../loop';
import {
	canKneel,
	defaultCoverTuning,
	inCover,
	kneelWanted,
	moving,
	pickCrouch,
	stepCover
} from './cover';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	pickGuardian,
	stepGuardian,
	tapForm,
	type GuardianTuning,
	type GuardianWorld,
	type ModeState
} from './guardian';

const c = defaultCoverTuning;
const tuning: GuardianTuning = { ...defaultGuardianTuning };
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const world: GuardianWorld = {
	graze: passThrough,
	grazeRadius: defaultGrazeTuning.radius,
	ground: [street],
	minSpeed: 40
};
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const east = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
const battloid = (): ModeState => ({
	...tapForm(createMode()),
	form: 'battloid',
	progress: 1,
	stand: 1,
	grounded: true
});
const standingAt = (x: number): FlightState => ({
	position: { x, y: defaultBattloidTuning.footHeight, z: 0 },
	orientation: east,
	speed: 0
});
/** One step with C held (`crouch`) or not. */
const press = (mode: ModeState, crouch: boolean, intent = still, firing = false) =>
	stepCover(mode, { crouch, firing, intent }, STEP_MS, c);

function hold(mode: ModeState, craft: FlightState, seconds: number, intent = still) {
	let footfalls = 0;
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		const step = stepGuardian(mode, craft, intent, STEP_MS, tuning, world);
		({ mode, craft } = step);
		if (step.footfall) footfalls++;
	}
	return { mode, craft, footfalls };
}

describe('the crouch input, per device (#1108)', () => {
	it('is the pilot’s crouch: C held (#416), the pad’s left stick pressed in, the Crouch button', () => {
		expect(KEYS.crouch).toEqual(['KeyC']);
		expect(PAD.battloidCrouch).toEqual([10]);
		const row = controlRows('drag', false, true).find((r) => r.action === 'Battloid: crouch');
		expect(row).toEqual({
			action: 'Battloid: crouch',
			keys: `hold ${keyOf('crouch')} · move to stand`,
			pad: `hold ${padOf('battloidCrouch')} · move to stand`,
			touch: 'Hold the Crouch button'
		});
		expect(row!.pad).toContain('LS');
	});

	it('lists no take-cover row any more', () => {
		const actions = controlRows('drag', false, true, true).map((r) => r.action);
		expect(actions.some((a) => /cover/i.test(a))).toBe(false);
	});

	it('ships standard, with ?crouch=off the kill switch', () => {
		expect(pickCrouch('')).toBe(true);
		expect(pickCrouch('?crouch=off')).toBe(false);
		expect(pickGuardian('', 'city')!.cover).toEqual(c);
		expect(pickGuardian('?crouch=off', 'city')!.cover).toBeNull();
	});
});

describe('crouching and standing (#1108)', () => {
	it('held, it kneels with nothing near; let go, it stands', () => {
		const down = press(battloid(), true);
		expect(down.cover).toBe(true);
		expect(kneelWanted(down)).toBe(true);
		expect(press(down, false).cover).toBe(false);
	});

	it('only a Battloid on its feet: Fighter and Guardian do nothing with it', () => {
		expect(press({ ...battloid(), form: 'guardian', stand: 0 }, true).cover).toBeFalsy();
		expect(
			press({ ...battloid(), form: 'fighter', stand: 0, grounded: false }, true).cover
		).toBeFalsy();
		expect(press({ ...battloid(), grounded: false }, true).cover).toBeFalsy();
		expect(canKneel(battloid())).toBe(true);
	});

	it('walking, strafing or boosting stands it up, held or not; turning to aim does not', () => {
		const down = press(battloid(), true);
		expect(press(down, true, { ...still, pitch: -1 }).cover).toBe(false);
		expect(press(down, true, { ...still, boost: true }).cover).toBe(false);
		const strafe = keyGround({ left: false, right: true, turnLeft: false, turnRight: false });
		expect(press(down, true, { ...still, ground: strafe }).cover).toBe(false);
		const turn = keyGround({ left: false, right: false, turnLeft: true, turnRight: false });
		expect(press(down, true, { ...still, ground: turn }).cover).toBe(true);
		// Stopped again with C still held, it goes back down.
		expect(press(press(down, true, { ...still, pitch: -1 }), true).cover).toBe(true);
	});

	it('with ?strafe=off, A and D turn again, and turning keeps it down', () => {
		// No ground reading: the roll turns (core/input/strafe groundInput), it does not move.
		const down = press(battloid(), true);
		const roll: InputIntent = { ...still, roll: 1 };
		expect(moving(roll)).toBe(false);
		expect(press(down, true, roll).cover).toBe(true);
		expect(press(down, true, { ...still, pitch: 1 }).cover).toBe(false);
	});

	it('firing brings it up, and it ducks back down `peekMs` after the trigger is let go', () => {
		let mode = press(battloid(), true);
		mode = press(mode, true, still, true);
		expect(mode.cover).toBe(true);
		expect(kneelWanted(mode)).toBe(false);
		for (let t = STEP_MS; t < c.peekMs; t += STEP_MS) mode = press(mode, true);
		expect(kneelWanted(mode)).toBe(false);
		mode = press(mode, true);
		expect(kneelWanted(mode)).toBe(true);
	});
});

describe('kneeling on its legs (#689)', () => {
	it('goes down onto its knee with its soles on the street, and stands back up on a move', () => {
		const down = hold(press(battloid(), true), standingAt(0), c.downSeconds + 0.2);
		expect(down.mode.crouch).toBe(1);
		expect(down.craft.position.y).toBeCloseTo(c.footHeight, 3);
		expect(inCover(down.mode)).toBe(true);
		const walk: InputIntent = { ...still, pitch: -1 };
		const up = hold(press(down.mode, true, walk), down.craft, c.upSeconds + 0.3, walk);
		expect(up.mode.crouch).toBe(0);
		expect(up.craft.position.y).toBeCloseTo(defaultBattloidTuning.footHeight, 3);
		expect(inCover(up.mode)).toBe(false);
	});

	it('turns on the spot on its knee without a step', () => {
		const down = hold(press(battloid(), true), standingAt(0), c.downSeconds + 0.2);
		const turn: InputIntent = {
			...still,
			ground: keyGround({ left: false, right: false, turnLeft: false, turnRight: true })
		};
		const turned = hold(press(down.mode, true, turn), down.craft, 1.5, turn);
		expect(turned.footfalls).toBe(0);
		expect(turned.mode.crouch).toBe(1);
	});

	it('gets off its knee before it crouches back to Guardian', () => {
		const down = hold(press(battloid(), true), standingAt(0), c.downSeconds + 0.2);
		const fold = press({ ...down.mode, form: 'guardian' }, true);
		const step = stepGuardian(fold, down.craft, still, STEP_MS, tuning, world);
		expect(step.mode.stand).toBe(1);
		expect(step.mode.crouch!).toBeLessThan(1);
	});

	it('with ?crouch=off it never kneels', () => {
		const off: GuardianTuning = { ...tuning, cover: null };
		let mode: ModeState = { ...battloid(), cover: true };
		let craft = standingAt(0);
		for (let t = 0; t < 1000; t += STEP_MS)
			({ mode, craft } = stepGuardian(mode, craft, still, STEP_MS, off, world));
		expect(mode.crouch ?? 0).toBe(0);
		expect(craft.position.y).toBeCloseTo(defaultBattloidTuning.footHeight, 3);
	});
});
