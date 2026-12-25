/**
 * Battloid's thruster hop (#705): a short burst on the leg thrusters, onto a
 * low roof or over a wreck, and a heavy landing. A hop, never flight.
 */
import { describe, expect, it } from 'vitest';
import { G } from '../arrival/debris';
import type { Graze } from '../collision/graze';
import { defaultGrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import type { Quat } from '../math';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	footThrust,
	holdForm,
	pickGuardian,
	stepGuardian,
	tapForm,
	type GuardianTuning,
	type GuardianWorld,
	type ModeState
} from './guardian';
import { canHop, defaultHopTuning, hopPeak, hopRise, pickHop, pickHopTuning } from './hop';

const tuning: GuardianTuning = defaultGuardianTuning;
const b = defaultBattloidTuning;
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const worldOf = (ground: readonly Box[]): GuardianWorld => ({
	graze: passThrough,
	grazeRadius: defaultGrazeTuning.radius,
	ground,
	minSpeed: 40
});
const flat = worldOf([street]);
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const jump: InputIntent = { ...still, hop: true };
/** Facing +X. */
const east: Quat = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

const guardian = (): ModeState => ({ ...tapForm(createMode()), progress: 1, grounded: true });
const battloid = (): ModeState => ({ ...guardian(), form: 'battloid', stand: 1 });
const at = (x: number, sole = 0): FlightState => ({
	position: { x, y: sole + b.footHeight, z: 0 },
	orientation: east,
	speed: 0
});

/** Steps it: the first step with `first`, the rest with `then`. */
function fly(
	mode: ModeState,
	craft: FlightState,
	first: InputIntent,
	then: InputIntent,
	seconds: number,
	world = flat,
	t = tuning
) {
	const soles: number[] = [];
	const plumes: number[] = [];
	const landed: number[] = [];
	let hops = 0;
	for (let ms = 0; ms < seconds * 1000; ms += STEP_MS) {
		const step = stepGuardian(mode, craft, ms === 0 ? first : then, STEP_MS, t, world);
		({ mode, craft } = step);
		if (step.hopped) hops++;
		if (step.landed !== null) landed.push(step.landed);
		soles.push(craft.position.y - b.footHeight);
		plumes.push(footThrust(mode, then.boost, craft.speed, false, t));
	}
	return { mode, craft, soles, plumes, landed, hops };
}

describe('the thruster hop (#705)', () => {
	it('is on unless the link says hop=off', () => {
		expect(pickHop('')).toBe(true);
		expect(pickHop('?hop=off')).toBe(false);
		expect(pickGuardian('', 'city')?.hop).toEqual(defaultHopTuning);
		expect(pickGuardian('?hop=off', 'city')?.hop).toBeNull();
	});

	it('rises about 14.6 m, at the top in about 0.69 s (the high hop, #2354, at 2.0x gravity, #3022)', () => {
		expect(pickHopTuning('?hop=high')).toBe(defaultHopTuning);
		const peak = hopPeak(defaultHopTuning, G);
		expect(peak).toBeCloseTo(14.6, 1);
		expect(hopRise(defaultHopTuning, G)).toBeCloseTo(0.69, 2);
		const { soles } = fly(battloid(), at(0), jump, still, 3);
		expect(Math.max(...soles)).toBeCloseTo(peak, 0);
		const top = soles.indexOf(Math.max(...soles));
		expect(((top + 1) * STEP_MS) / 1000).toBeCloseTo(hopRise(defaultHopTuning, G), 1);
	});

	it('comes back down on its own and lands with a thud', () => {
		const { mode, soles, landed, hops } = fly(battloid(), at(0), jump, still, 5);
		expect(hops).toBe(1);
		expect(mode.grounded).toBe(true);
		expect(soles.at(-1)).toBeCloseTo(0, 3);
		expect(landed).toHaveLength(1);
		// A heavy landing: well past the thud's threshold, so the slam and the dust fire.
		expect(landed[0]).toBeGreaterThan(tuning.thudSpeed * 3);
		expect(landed[0]).toBeGreaterThan(30);
	});

	it('flares the foot thrusters full while it burns, and not after', () => {
		const { plumes } = fly(battloid(), at(0), jump, still, 2);
		const burnSteps = Math.floor((defaultHopTuning.burnSeconds * 1000) / STEP_MS);
		expect(plumes.slice(0, burnSteps).every((p) => p === 1)).toBe(true);
		expect(plumes.at(-1)).toBe(0);
	});

	it('is a hop, not flight: boost held in the air lifts a Battloid no higher', () => {
		const plain = fly(battloid(), at(0), jump, still, 5);
		const boosted = fly(battloid(), at(0), jump, { ...still, boost: true }, 5);
		expect(Math.max(...boosted.soles)).toBeCloseTo(Math.max(...plain.soles), 3);
		expect(boosted.mode.grounded).toBe(true);
	});

	it('pushes off only from its feet: a press in the air does nothing', () => {
		// Held through the whole hop (about 1.33 s in the air), so never pressed from its feet.
		const { hops, soles } = fly(battloid(), at(0), jump, jump, 1.2);
		expect(hops).toBe(1);
		expect(Math.max(...soles)).toBeLessThan(hopPeak(defaultHopTuning, G) + 0.5);
	});

	it('hops again once it has landed', () => {
		const first = fly(battloid(), at(0), jump, still, 5);
		const second = fly(first.mode, first.craft, jump, still, 5);
		expect(second.hops).toBe(1);
		expect(second.landed).toHaveLength(1);
	});

	it('is Battloid only: Guardian, a half-stood machine, cover and a kneel stay put', () => {
		expect(canHop(battloid())).toBe(true);
		expect(canHop(guardian())).toBe(false);
		expect(canHop({ ...battloid(), stand: 0.5 })).toBe(false);
		expect(canHop({ ...battloid(), grounded: false })).toBe(false);
		expect(canHop({ ...battloid(), cover: true })).toBe(false);
		expect(canHop({ ...battloid(), crouch: 0.3 })).toBe(false);
		expect(canHop({ ...battloid(), form: 'guardian' })).toBe(false);
		const g = fly(
			guardian(),
			{ ...at(0), position: { x: 0, y: tuning.footHeight, z: 0 } },
			jump,
			still,
			1
		);
		expect(g.hops).toBe(0);
	});

	it('does nothing with the kill switch', () => {
		const off = { ...tuning, hop: null };
		const { hops, soles } = fly(battloid(), at(0), jump, still, 2, flat, off);
		expect(hops).toBe(0);
		expect(Math.max(...soles)).toBeCloseTo(0, 3);
	});

	it('nor with the pilot out', () => {
		const step = stepGuardian(battloid(), at(0), jump, STEP_MS, tuning, flat, true);
		expect(step.hopped).toBeUndefined();
		expect(step.mode.vy).toBeLessThanOrEqual(0);
	});

	it('cut short by the change to Fighter, leaves no burn for the next Guardian (#2681)', () => {
		// The hold completes a step into the burn, as when the hop is pressed late in it.
		const hopped = fly(battloid(), at(0), jump, still, STEP_MS / 1000);
		expect(hopped.hops).toBe(1);
		expect(hopped.mode.hop).toBeGreaterThan(0);
		const flown = fly(holdForm(hopped.mode), hopped.craft, still, still, 3);
		expect(flown.mode).toMatchObject({ form: 'fighter', stand: 0, progress: 0 });

		// In the air, the next tap falls just as it would had it never hopped.
		const after = (mode: ModeState) => fly(tapForm(mode), flown.craft, still, still, 0.5).mode.vy;
		expect(after(flown.mode)).toBeCloseTo(after({ ...flown.mode, hop: 0 }), 5);
		expect(flown.mode.hop).toBe(0);
	});

	it('takes it up onto a 12 m podium roof from beside it, walking in', () => {
		// The podium's face 4 m ahead of the legs' reach; its roof 12 m up.
		const podium = box({ x: 50, y: 6, z: 0 }, { x: 40, y: 6, z: 20 });
		const world = worldOf([street, podium]);
		const walk: InputIntent = { ...still, pitch: -1 };
		const blocked = fly(battloid(), at(0), walk, walk, 3, world);
		expect(blocked.mode.grounded).toBe(true);
		expect(blocked.soles.at(-1)).toBeCloseTo(0, 1);
		const hopped = fly(battloid(), at(0), { ...walk, hop: true }, walk, 2.5, world);
		expect(hopped.mode.grounded).toBe(true);
		expect(hopped.soles.at(-1)).toBeCloseTo(12, 1);
		expect(hopped.landed).toHaveLength(1);
	});

	it('clears a wreck in the street, walking on over it', () => {
		// A 3 m wreck 10 m long, ahead.
		const wreck = box({ x: 25, y: 1.5, z: 0 }, { x: 5, y: 1.5, z: 4 });
		const world = worldOf([street, wreck]);
		const walk: InputIntent = { ...still, pitch: -1 };
		const { craft, mode } = fly(battloid(), at(0), { ...walk, hop: true }, walk, 4, world);
		expect(mode.grounded).toBe(true);
		expect(craft.position.x).toBeGreaterThan(40);
	});
});

describe('the high hop (#2354, standard since #2414)', () => {
	it('takes it up onto a 12 m roof, and at 2.0x gravity no longer onto an 18 m one (#3022)', () => {
		const walk: InputIntent = { ...still, pitch: -1 };
		const onto = (height: number) => {
			const roof = box({ x: 50, y: height / 2, z: 0 }, { x: 40, y: height / 2, z: 20 });
			const world = worldOf([street, roof]);
			return fly(battloid(), at(0), { ...walk, hop: true }, walk, 3, world);
		};
		const low = onto(12);
		expect(low.mode.grounded).toBe(true);
		expect(low.soles.at(-1)).toBeCloseTo(12, 1);
		expect(onto(18).soles.at(-1)).toBeCloseTo(0, 1);
	});

	it("leaves Guardian's fall alone", () => {
		const { speed, thrust, burnSeconds } = defaultHopTuning;
		const cityFall: GuardianTuning = { ...tuning, hop: { speed, thrust, burnSeconds } };
		const air = (t: GuardianTuning) =>
			stepGuardian({ ...guardian(), grounded: false }, at(0, 30), still, STEP_MS, t, flat).mode.vy;
		expect(air(tuning)).toBeCloseTo(air(cityFall), 6);
	});
});
