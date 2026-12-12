/**
 * Battloid takes cover (#689, slice 1): the context button facing a wall
 * puts it on one knee, moving stands it up, firing brings it up to shoot and
 * it ducks back after. The occlusion itself is cover.fire.test.ts.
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
	coverAhead,
	coverOffer,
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
/** A wall 20 m tall, its -x face at x = 10, along z. */
const wall: Box = box({ x: 12, y: 10, z: 0 }, { x: 2, y: 10, z: 40 });
/** A parked car's box: 1.6 m tall. */
const car: Box = box({ x: 6, y: 0.8, z: 0 }, { x: 2.2, y: 0.8, z: 1 });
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
const press = (mode: ModeState, offer: 'cover' | 'rise' | null, intent = still, firing = false) =>
	stepCover(mode, { press: offer, firing, intent }, STEP_MS, c);

function hold(mode: ModeState, craft: FlightState, seconds: number, intent = still) {
	let footfalls = 0;
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		const step = stepGuardian(mode, craft, intent, STEP_MS, tuning, world);
		({ mode, craft } = step);
		if (step.footfall) footfalls++;
	}
	return { mode, craft, footfalls };
}

describe('the cover input, per device (#689)', () => {
	it('is the one context button: F (#920), the pad B, the centred prompt', () => {
		expect(KEYS.exit[0]).toBe('KeyF');
		expect(PAD.exit[0]).toBe(1);
		const row = controlRows('drag', false, true).find((r) =>
			r.action.startsWith('Battloid: take cover')
		);
		expect(row).toBeDefined();
		expect(row!.keys).toContain(keyOf('exit'));
		expect(row!.pad).toContain(padOf('exit'));
		expect(row!.touch).toBe('Tap the prompt in the centre');
	});

	it('ships standard, with ?crouch=off the kill switch', () => {
		expect(pickCrouch('')).toBe(true);
		expect(pickCrouch('?crouch=off')).toBe(false);
		expect(pickGuardian('', 'city')!.cover).toEqual(c);
		expect(pickGuardian('?crouch=off', 'city')!.cover).toBeNull();
	});
});

describe('what counts as cover (#689)', () => {
	const at = { x: 3, y: defaultBattloidTuning.footHeight, z: 0 };
	it('a wall in front, inside reach', () => {
		expect(coverAhead([street, wall], at, 0, { x: 1, z: 0 }, c)).toBe(true);
	});
	it('not one behind, nor one out of reach', () => {
		expect(coverAhead([street, wall], at, 0, { x: -1, z: 0 }, c)).toBe(false);
		expect(coverAhead([street, wall], { ...at, x: -20 }, 0, { x: 1, z: 0 }, c)).toBe(false);
	});
	it('not a lamp post: too thin to hide behind', () => {
		const post: Box = box({ x: 6, y: 5, z: 0 }, { x: 0.2, y: 5, z: 0.2 });
		expect(coverAhead([street, post], at, 0, { x: 1, z: 0 }, c)).toBe(false);
	});
	it('not a parked car: it is a tenth of a kneeling Battloid', () => {
		expect(coverAhead([street, car], at, 0, { x: 1, z: 0 }, c)).toBe(false);
	});
	it('is offered only to a Battloid on its feet, and in it the offer is to leave', () => {
		const offer = (mode: ModeState) =>
			coverOffer(mode, at, { x: 1, y: 0, z: 0 }, [street, wall], at.y, c);
		expect(offer(battloid())).toBe('cover');
		expect(offer({ ...battloid(), form: 'guardian', stand: 0 })).toBeNull();
		expect(offer({ ...battloid(), grounded: false })).toBeNull();
		expect(offer({ ...battloid(), cover: true })).toBe('rise');
		expect(coverOffer(battloid(), at, { x: 1, y: 0, z: 0 }, [street, wall], at.y, null)).toBeNull();
	});
});

describe('taking cover and leaving it (#689)', () => {
	it('the press takes it, the press again leaves it', () => {
		const down = press(battloid(), 'cover');
		expect(down.cover).toBe(true);
		expect(kneelWanted(down)).toBe(true);
		expect(press(down, 'rise').cover).toBe(false);
	});

	it('walking, strafing or boosting leaves it; turning to aim does not', () => {
		const down = press(battloid(), 'cover');
		expect(press(down, null, { ...still, pitch: -1 }).cover).toBe(false);
		expect(press(down, null, { ...still, boost: true }).cover).toBe(false);
		const strafe = keyGround({ left: false, right: true, turnLeft: false, turnRight: false });
		expect(press(down, null, { ...still, ground: strafe }).cover).toBe(false);
		const turn = keyGround({ left: false, right: false, turnLeft: true, turnRight: false });
		expect(press(down, null, { ...still, ground: turn }).cover).toBe(true);
	});

	it('with ?strafe=off, A and D turn again, and turning keeps it in cover', () => {
		// No ground reading: the roll turns (core/input/strafe groundInput), it does not move.
		const down = press(battloid(), 'cover');
		const roll: InputIntent = { ...still, roll: 1 };
		expect(moving(roll)).toBe(false);
		expect(press(down, null, roll).cover).toBe(true);
		expect(press(down, null, { ...still, pitch: 1 }).cover).toBe(false);
	});

	it('firing brings it up, and it ducks back down `peekMs` after the trigger is let go', () => {
		let mode = press(battloid(), 'cover');
		mode = press(mode, null, still, true);
		expect(mode.cover).toBe(true);
		expect(kneelWanted(mode)).toBe(false);
		for (let t = STEP_MS; t < c.peekMs; t += STEP_MS) mode = press(mode, null);
		expect(kneelWanted(mode)).toBe(false);
		mode = press(mode, null);
		expect(kneelWanted(mode)).toBe(true);
	});
});

describe('kneeling on its legs (#689)', () => {
	it('goes down onto its knee with its soles on the street, and stands back up on a move', () => {
		const down = hold(press(battloid(), 'cover'), standingAt(0), c.downSeconds + 0.2);
		expect(down.mode.crouch).toBe(1);
		expect(down.craft.position.y).toBeCloseTo(c.footHeight, 3);
		expect(inCover(down.mode)).toBe(true);
		const walk: InputIntent = { ...still, pitch: -1 };
		const up = hold(press(down.mode, null, walk), down.craft, c.upSeconds + 0.3, walk);
		expect(up.mode.crouch).toBe(0);
		expect(up.craft.position.y).toBeCloseTo(defaultBattloidTuning.footHeight, 3);
		expect(inCover(up.mode)).toBe(false);
	});

	it('turns on the spot on its knee without a step', () => {
		const down = hold(press(battloid(), 'cover'), standingAt(0), c.downSeconds + 0.2);
		const turn: InputIntent = {
			...still,
			ground: keyGround({ left: false, right: false, turnLeft: false, turnRight: true })
		};
		const turned = hold(press(down.mode, null, turn), down.craft, 1.5, turn);
		expect(turned.footfalls).toBe(0);
		expect(turned.mode.crouch).toBe(1);
	});

	it('gets off its knee before it crouches back to Guardian', () => {
		const down = hold(press(battloid(), 'cover'), standingAt(0), c.downSeconds + 0.2);
		const fold = press({ ...down.mode, form: 'guardian' }, null);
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
