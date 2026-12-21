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
	pickGuardian,
	stepGuardian,
	tapForm,
	type GuardianTuning,
	type GuardianWorld,
	type ModeState
} from './guardian';
import {
	canHop,
	defaultHopTuning,
	highHopTuning,
	hopPeak,
	hopRise,
	pickHop,
	pickHopTuning
} from './hop';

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

	it('rises about 12 m: over a wreck, and onto a low roof with the step up', () => {
		const peak = hopPeak(defaultHopTuning, G);
		expect(peak).toBeGreaterThan(10.5);
		expect(peak).toBeLessThan(14);
		const { soles } = fly(battloid(), at(0), jump, still, 4);
		expect(Math.max(...soles)).toBeCloseTo(peak, 0);
	});

	it('comes back down on its own and lands with a thud', () => {
		const { mode, soles, landed, hops } = fly(battloid(), at(0), jump, still, 5);
		expect(hops).toBe(1);
		expect(mode.grounded).toBe(true);
		expect(soles.at(-1)).toBeCloseTo(0, 3);
		expect(landed).toHaveLength(1);
		// A heavy landing: well past the thud's threshold, so the slam and the dust fire.
		expect(landed[0]).toBeGreaterThan(tuning.thudSpeed * 3);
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
		const { hops, soles } = fly(battloid(), at(0), jump, jump, 3);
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

	it('takes it up onto a 12 m podium roof from beside it, walking in', () => {
		// The podium's face 4 m ahead of the legs' reach; its roof 12 m up.
		const podium = box({ x: 50, y: 6, z: 0 }, { x: 40, y: 6, z: 20 });
		const world = worldOf([street, podium]);
		const walk: InputIntent = { ...still, pitch: -1 };
		const blocked = fly(battloid(), at(0), walk, walk, 3, world);
		expect(blocked.mode.grounded).toBe(true);
		expect(blocked.soles.at(-1)).toBeCloseTo(0, 1);
		const hopped = fly(battloid(), at(0), { ...walk, hop: true }, walk, 3.5, world);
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

describe('the high hop (#2354, `?hop=high`)', () => {
	const high: GuardianTuning = { ...tuning, hop: highHopTuning };

	it('is the Experimental choice: today first, high only when the link says so', () => {
		expect(pickHopTuning('')).toBe(defaultHopTuning);
		expect(pickHopTuning('?hop=high')).toBe(highHopTuning);
		expect(pickHopTuning('?hop=HIGH')).toBe(highHopTuning);
		expect(pickHopTuning('?hop=off')).toBeNull();
		expect(pickHopTuning('?hop=current')).toBe(defaultHopTuning);
		expect(pickGuardian('?hop=high', 'city')?.hop).toBe(highHopTuning);
		expect(pickHop('?hop=high')).toBe(true);
	});

	it('rises about 20 m, reaching the top far quicker than today', () => {
		const peak = hopPeak(highHopTuning, G);
		expect(peak).toBeGreaterThan(18);
		expect(peak).toBeLessThan(22);
		const today = hopRise(defaultHopTuning, G);
		expect(hopRise(highHopTuning, G)).toBeLessThan(today * 0.7);
		const { soles } = fly(battloid(), at(0), jump, still, 3, flat, high);
		expect(Math.max(...soles)).toBeCloseTo(peak, 0);
		const top = soles.indexOf(Math.max(...soles));
		expect(((top + 1) * STEP_MS) / 1000).toBeCloseTo(hopRise(highHopTuning, G), 1);
	});

	it('is still a hop: down on its own sooner than today, hard, and boost lifts it no higher', () => {
		const { mode, soles, landed, hops } = fly(battloid(), at(0), jump, still, 3, flat, high);
		expect(hops).toBe(1);
		expect(mode.grounded).toBe(true);
		expect(soles.at(-1)).toBeCloseTo(0, 3);
		expect(landed).toHaveLength(1);
		expect(landed[0]).toBeGreaterThan(30);
		const boosted = fly(battloid(), at(0), jump, { ...still, boost: true }, 3, flat, high);
		expect(Math.max(...boosted.soles)).toBeCloseTo(Math.max(...soles), 3);
		expect(boosted.mode.grounded).toBe(true);
	});

	it('flares the foot thrusters for its shorter burn', () => {
		const { plumes } = fly(battloid(), at(0), jump, still, 2, flat, high);
		const burnSteps = Math.floor((highHopTuning.burnSeconds * 1000) / STEP_MS);
		expect(plumes.slice(0, burnSteps).every((p) => p === 1)).toBe(true);
		expect(plumes.at(-1)).toBe(0);
	});

	it("takes it up onto a 20 m roof that today's hop cannot reach", () => {
		const roof = box({ x: 50, y: 9, z: 0 }, { x: 40, y: 9, z: 20 });
		const world = worldOf([street, roof]);
		const walk: InputIntent = { ...still, pitch: -1 };
		const today = fly(battloid(), at(0), { ...walk, hop: true }, walk, 4, world);
		expect(today.soles.at(-1)).toBeCloseTo(0, 1);
		const hopped = fly(battloid(), at(0), { ...walk, hop: true }, walk, 3, world, high);
		expect(hopped.mode.grounded).toBe(true);
		expect(hopped.soles.at(-1)).toBeCloseTo(18, 1);
	});

	it("leaves Guardian's fall alone", () => {
		const air = (t: GuardianTuning) =>
			stepGuardian({ ...guardian(), grounded: false }, at(0, 30), still, STEP_MS, t, flat).mode.vy;
		expect(air(high)).toBeCloseTo(air(tuning), 6);
	});
});
